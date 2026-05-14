import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { cookies } from 'next/headers';
import { verifySession } from '@/lib/auth-utils';
import { validateStatusTransition, getTimestampFieldForStatus, getUserFieldForStatus } from '@/lib/utils/validate-transition';
import { reportsService } from '@/lib/services/reports-service';
import { notifyReportClosedEmail } from '@/lib/notifications';

// Ensure Turbopack doesn't expect static manifests for this route
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const runtime = 'nodejs';
export const fetchCache = 'force-no-store';

// Reference data cache — stations/users change infrequently
// Complexity: Time O(1) per lookup | Space O(stations + users)
interface RefCache<T> { data: T; ts: number }
const REF_CACHE_TTL = 1000 * 60 * 10; // 10 minutes
let stationsCache: RefCache<Array<{ id: string; code: string; name: string }>> | null = null;
let usersCache: RefCache<Array<{ id: string; full_name: string; email: string }>> | null = null;

async function getCachedStations() {
  if (stationsCache && Date.now() - stationsCache.ts < REF_CACHE_TTL) {
    return stationsCache.data;
  }
  const { data } = await supabase.from('stations').select('id, code, name');
  const result = data ?? [];
  stationsCache = { data: result, ts: Date.now() };
  return result;
}

async function getCachedUsers() {
  if (usersCache && Date.now() - usersCache.ts < REF_CACHE_TTL) {
    return usersCache.data;
  }
  const { data } = await supabase.from('users').select('id, full_name, email');
  const result = data ?? [];
  usersCache = { data: result, ts: Date.now() };
  return result;
}



// GET all reports (from Google Sheets via shared service)
export async function GET(request: Request) {
    const startTime = Date.now();
    try {
        const cookieStore = await cookies();
        const token = cookieStore.get('session')?.value;
        const payload = token ? await verifySession(token) : null;

        if (!payload) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const status = searchParams.get('status');
        const station = searchParams.get('station');
        const search = searchParams.get('search');
        const from = searchParams.get('from');
        const to = searchParams.get('to');
        const sourceParam = searchParams.get('source'); // 'sheets' | 'sync' | null

        // Fetch using the shared service with optional source control
        const source: 'sheets' | 'sync' = sourceParam === 'sync' ? 'sync' : 'sheets';
        const allReports = await reportsService.getReports({ source });

        // Single-pass filter with combined predicate (eliminates sequential .filter() chains)
        const filterByStatus = status && status !== 'all';
        const filterByStation = station && station !== 'all';
        const filterBySearch = !!search;
        const filterByFrom = !!from;
        const filterByTo = !!to;
        const q = search?.toLowerCase();
        const fromMs = from ? new Date(from).getTime() : 0;
        const toMs = to ? new Date(to).getTime() : 0;

        const filteredData = allReports.filter(r => {
            if (filterByStatus && r.status !== status) return false;
            if (filterByStation && r.station_id !== station && r.branch !== station) return false;
            if (filterBySearch && !(
                r.title?.toLowerCase().includes(q!) ||
                r.description?.toLowerCase().includes(q!) ||
                r.id?.toLowerCase().includes(q!)
            )) return false;
            if (filterByFrom && new Date(r.created_at).getTime() < fromMs) return false;
            if (filterByTo && new Date(r.created_at).getTime() > toMs) return false;
            return true;
        });

        const duration = Date.now() - startTime;
        console.log(`[API] GET /admin/reports - Found ${filteredData.length}/${allReports.length} reports in ${duration}ms`);

        return NextResponse.json(filteredData, {
            headers: { 'Cache-Control': 'private, no-cache' },
        });
    } catch (error) {
        console.error('Error fetching reports:', error);
        return NextResponse.json({ error: 'Gagal memuat laporan' }, { status: 500 });
    }
}

// PATCH to update report status
export async function PATCH(request: Request) {
    try {
        const cookieStore = await cookies();
        const token = cookieStore.get('session')?.value ?? null;
        if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const session = await verifySession(token);
        if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const body = await request.json();
        const { reportId, action, notes, resolution_evidence_url } = body;

        if (!reportId || !action) {
            return NextResponse.json({ error: 'reportId dan action wajib diisi' }, { status: 400 });
        }

        const report = await reportsService.getReportById(reportId);

        if (!report) {
            return NextResponse.json({ error: 'Laporan tidak ditemukan' }, { status: 404 });
        }

        const userRole = session.role;
        const userId = session.id;

        if (!userRole) {
            return NextResponse.json({ error: 'Role pengguna tidak ditemukan' }, { status: 400 });
        }

        // Validate transition
        const validation = validateStatusTransition(report.status, action, userRole);
        if (!validation.valid) {
            return NextResponse.json({ error: validation.error }, { status: 403 });
        }

        const newStatus = validation.newStatus!;
        const updateData: Record<string, unknown> = {
            status: newStatus,
            updated_at: new Date().toISOString(),
        };

        // Set timestamp field for the transition
        const timestampField = getTimestampFieldForStatus(newStatus);
        if (timestampField) {
            updateData[timestampField] = new Date().toISOString();
        }

        // Set user field for the transition
        const userField = getUserFieldForStatus(newStatus);
        if (userField && userId) {
            updateData[userField] = userId;
        }

        // Add notes if provided
        if (notes) {
            if (action === 'verify') {
                updateData.validation_notes = notes;
            } else if (action === 'close') {
                updateData.investigator_notes = notes;
            } else if (action === 'reopen') {
                updateData.manager_notes = notes;
            }
        }

        // Add resolution evidence URL if provided
        if (resolution_evidence_url) {
            updateData.resolution_evidence_url = resolution_evidence_url;
        }

        // If reopening, clear resolved timestamps
        if (action === 'reopen') {
            updateData.resolved_at = null;
            updateData.resolved_by = null;
        }

        const updatedReport = await reportsService.updateReport(reportId, updateData);

        if (!updatedReport) {
             return NextResponse.json({ error: 'Gagal mengupdate laporan' }, { status: 500 });
        }

        if (
            newStatus === 'CLOSED' &&
            String(report.status || '').toUpperCase() !== 'CLOSED'
        ) {
            notifyReportClosedEmail(updatedReport).catch((notificationError) => {
                console.warn('[ADMIN_REPORTS] Report closed notification failed:', notificationError);
            });
        }

        return NextResponse.json({ success: true, newStatus });
    } catch (error) {
        console.error('Error updating report:', error);
        return NextResponse.json({ error: 'Gagal mengubah status' }, { status: 500 });
    }
}
