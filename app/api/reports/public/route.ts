/**
 * @file
 * Dibuat oleh Claude
 * 
 * File ini berisi API route untuk pembuatan laporan publik
 * Mendukung pembuatan laporan tanpa login dengan email reporter
 */

import { NextResponse } from 'next/server';
import { reportsService } from '@/lib/services/reports-service';
import { notifyNewRecordEmail } from '@/lib/notifications';
import { persistReportMetadata } from '@/lib/report-persistence';
import { checkDbRateLimit, getClientIpFromRequest } from '@/lib/security/rate-limit';
import type { Report } from '@/types';

/**
 * Menangani request POST untuk membuat laporan publik
 * Menerima data laporan dengan email reporter, menyimpan ke database,
 * dan mengirim notifikasi email
 * @param request - Request object berisi data laporan publik di body JSON
 * @returns Response JSON dengan status sukses dan data laporan yang dibuat
 * @throws {Error} Jika terjadi kesalahan saat membuat laporan
 * @example
 * ```json
 * {
 *   "reporter_email": "user@example.com",
 *   "reporter_name": "John Doe",
 *   "title": "Judul Laporan",
 *   "description": "Deskripsi kejadian",
 *   "airline": "Garuda",
 *   "flight_number": "GA-101",
 *   "station_id": "CGK-001"
 * }
 * ```
 */
export async function POST(request: Request) {
  try {
    const clientIp = getClientIpFromRequest(request);
    const rateLimit = await checkDbRateLimit(`public-report:${clientIp}`, 5, 60 * 60_000);
    if (!rateLimit.success) {
      return NextResponse.json({ error: 'Terlalu banyak laporan. Coba lagi dalam 1 jam.' }, { status: 429 });
    }

    const body = await request.json();
    const email = String(body.reporter_email || '').trim();
    const title = String(body.title || '').trim();
    const description = String(body.description || '').trim();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: 'Email tidak valid' }, { status: 400 });
    }
    if (!title || !description) {
      return NextResponse.json({ error: 'Judul dan deskripsi wajib diisi' }, { status: 400 });
    }

    const {
      station_id,
      station_code,
      hub,
      jenis_maskapai,
      route,
      delay_code,
      delay_duration,
      area,
      incident_type_id,
      terminal_area_category,
      apron_area_category,
      general_category,
      week_in_month,
      form_submitted_at,
      form_completed_at,
      evidence_url,
      evidence_urls,
      severity,
      airlines,
      airline,
      flight_number,
      date_of_event,
      incident_date,
      root_cause,
      action_taken,
    } = body;

    const reportData: Partial<Report> = {
      reporter_email: email,
      reporter_name: body.reporter_name || email,
      title,
      description,
      location: body.location || '',
      specific_location: body.specific_location || body.location || '',
      airlines: airlines || airline || '',
      flight_number: flight_number || '',
      date_of_event: date_of_event || incident_date || '',
      area: area || '',
      category: body.main_category || 'Irregularity',
      irregularity_complain_category: incident_type_id || body.main_category || 'Irregularity',
      root_cause: root_cause || null,
      root_caused: root_cause || null,
      action_taken: action_taken || null,
      evidence_url: evidence_url || (Array.isArray(evidence_urls) && evidence_urls[0]) || '',
      evidence_urls: Array.isArray(evidence_urls) ? evidence_urls : (evidence_url ? [evidence_url] : []),
      severity: severity || 'low',
      status: 'OPEN',
      created_at: new Date().toISOString(),
      // CSV-aligned / derived fields
      station_id: station_id || null,
      station_code: station_code || station_id || null,
      branch: station_code || station_id || null,
      hub: hub || null,
      jenis_maskapai: jenis_maskapai || null,
      route: route || null,
      delay_code: delay_code || null,
      delay_duration: delay_duration || null,
      incident_type_id: incident_type_id || null,
      terminal_area_category: terminal_area_category || null,
      apron_area_category: apron_area_category || null,
      general_category: general_category || null,
      week_in_month: week_in_month || null,
      report: description,
      reporting_branch: station_code || station_id || null,
      kode_cabang: station_code || station_id || null,
      form_submitted_at: form_submitted_at || new Date().toISOString(),
      form_completed_at: form_completed_at || new Date().toISOString(),
    };

    const newReport = await reportsService.createReport(reportData);

    await persistReportMetadata(newReport).catch((persistError) => {
      console.warn('[Public Report] Metadata persistence failed (non-blocking):', persistError);
    });

    await notifyNewRecordEmail(newReport, 'public').catch((notificationError) => {
      console.warn('[Public Report] New-record notification failed:', notificationError);
    });

    return NextResponse.json({ success: true, message: 'Laporan berhasil dikirim', data: newReport }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Gagal mengirim laporan' }, { status: 500 });
  }
}
