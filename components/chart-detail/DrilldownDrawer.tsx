'use client';

import { motion, AnimatePresence } from 'framer-motion';
import { X, MapPin, Plane, AlertTriangle, Link as LinkIcon, Activity, List, Shield, Info, ClipboardList, Tag, FileText } from 'lucide-react';
import { useEffect } from 'react';
import type { Report } from '@/types';

interface DrilldownDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  data: any[];
}

/**
 * Mobile-First Drilldown Drawer Component
 * Renders an Avant-Garde list of specific report details with zero visual clutter.
 */
export function DrilldownDrawer({ isOpen, onClose, title, data }: DrilldownDrawerProps) {
  // Focus trapping and escape to close
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      window.addEventListener('keydown', handleEscape);
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm"
          />

          {/* Drawer Panel */}
          <motion.div
            initial={{ y: '100%', opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="fixed inset-x-0 bottom-0 z-50 flex flex-col h-[85vh] max-h-[800px] md:h-auto md:max-h-[85vh] md:w-[600px] md:right-4 md:bottom-4 md:left-auto bg-white/95 backdrop-blur-xl md:rounded-3xl rounded-t-3xl border border-white/20 shadow-[-10px_-10px_30px_rgba(0,0,0,0.05)] overflow-hidden"
          >
            {/* Mobile Drag Handle */}
            <div className="md:hidden flex justify-center pt-3 pb-1 w-full" onClick={onClose}>
              <div className="w-12 h-1.5 bg-slate-300 rounded-full" />
            </div>

            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white/50">
              <div>
                <h3 className="text-lg font-black text-slate-900 tracking-tight">{title}</h3>
                <p className="text-sm font-medium text-slate-500">{data.length} records found</p>
              </div>
              <button
                onClick={onClose}
                className="p-2 rounded-full hover:bg-slate-100 text-slate-500 transition-colors"
                aria-label="Close"
              >
                <X size={20} strokeWidth={2.5} />
              </button>
            </div>

            {/* Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar bg-slate-50/50">
              {data.map((record, idx) => {
                const isJoumpa = !!record.reportType && !!record.serviceType && !record.case_classification;
                
                // Exhaustive mapping logic based on user request
                const station = String(record.stations?.code || record.Branch || record.Bandara || record.branch || record.reporting_branch || record.kode_cabang || 'N/A');
                const airline = String(record.Airlines || record.airlines || record.airline || record.maskapai_lookup || 'Unknown Airline');
                const classification = String(record.reportType || record.case_classification || record.accident_incident || record['Case Classification'] || 'N/A');
                const category = String(record.category || record.main_category || record.case_category || record.irregularity_complain_category || record['Category'] || 'N/A');
                const rootTxt = String(record.report || record.identification_of_root || record.root_caused || record.root_cause || record.breakdown_caused || record.issue_caused || record['Root Cause'] || '-');
                // Evidence links - can be multiple separated by pipes, newlines, or commas
                const rawEvidence = record.evidence || record.evidence_url || record['Link Evidence'];
                const evidenceUrls: string[] = Array.isArray(record.evidence_urls) 
                  ? record.evidence_urls 
                  : (typeof rawEvidence === 'string' 
                      ? rawEvidence.split(/\s*[|\n,]\s*/).map(s => s.trim()).filter(url => url.startsWith('http')) 
                      : []);
                const hasEvidence = evidenceUrls.length > 0;

                // Supporting Evidence - can be multiple separated by semicolons, pipes, newlines, or commas
                const rawSupportingEvidence = record['Supporting Evidence'] || record.supporting_evidence || record.supportingEvidence;
                const supportingUrls: string[] = Array.isArray(record.supporting_urls) 
                  ? record.supporting_urls 
                  : (typeof rawSupportingEvidence === 'string' 
                      ? rawSupportingEvidence.split(/\s*[;|\n,]\s*/).map(s => s.trim()).filter(url => url.startsWith('http')) 
                      : []);
                const hasSupporting = supportingUrls.length > 0;

                return (
                  <div 
                    key={idx}
                    className="p-5 rounded-[28px] bg-white border border-slate-100 shadow-[0_4px_20px_rgba(0,0,0,0.03)] hover:shadow-[0_8px_30px_rgba(0,0,0,0.06)] transition-all duration-300 group overflow-hidden relative"
                  >
                    {/* Header: Station & Airline */}
                    <div className="flex items-start justify-between mb-5 relative z-10">
                      <div className="flex items-center gap-3">
                        <div className="flex flex-col">
                          <div className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.15em] text-slate-400 mb-0.5">
                            <MapPin size={10} strokeWidth={3} />
                            Station
                          </div>
                          <div className="font-black text-slate-900 text-lg leading-none tracking-tight">{station.toUpperCase()}</div>
                        </div>
                        <div className="h-8 w-px bg-slate-100 mx-1" />
                        <div className="flex flex-col">
                          <div className="flex items-center gap-1.5 text-[0.68rem] font-bold uppercase tracking-[0.15em] text-slate-400 mb-0.5">
                            <Plane size={10} strokeWidth={3} />
                            Airlines
                          </div>
                          <div className="font-black text-slate-900 text-base leading-none tracking-tight truncate max-w-[150px]">{airline}</div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 max-w-[200px] justify-end">
                        {evidenceUrls.map((url, uIdx) => (
                          <a 
                            key={uIdx}
                            href={url} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#6b8e3d]/10 text-[#6b8e3d] hover:bg-[#6b8e3d] hover:text-white transition-all duration-300 shadow-sm group/btn"
                            title={`View Evidence ${uIdx + 1}`}
                          >
                            <LinkIcon size={14} strokeWidth={3} className="group-hover/btn:scale-110 transition-transform" />
                            <span className="text-[0.65rem] font-black uppercase tracking-wider">
                              {evidenceUrls.length > 1 ? `Evidence ${uIdx + 1}` : 'Evidence'}
                            </span>
                          </a>
                        ))}
                      </div>
                    </div>

                    {/* Content Grid */}
                    <div className="grid grid-cols-1 gap-4 relative z-10">
                      <div className="grid grid-cols-2 gap-3">
                        <div className="p-3 rounded-2xl bg-slate-50/80 border border-slate-100/50">
                          <div className="flex items-center gap-1.5 text-[0.62rem] font-black uppercase tracking-[0.2em] text-slate-400 mb-1.5">
                            <ClipboardList size={10} strokeWidth={3} />
                            Classification
                          </div>
                          <div className="text-xs font-bold text-slate-700 line-clamp-2">{classification}</div>
                        </div>
                        <div className="p-3 rounded-2xl bg-slate-50/80 border border-slate-100/50">
                          <div className="flex items-center gap-1.5 text-[0.62rem] font-black uppercase tracking-[0.2em] text-slate-400 mb-1.5">
                            <Tag size={10} strokeWidth={3} />
                            Category
                          </div>
                          <div className="text-xs font-bold text-slate-700 line-clamp-2">{category}</div>
                        </div>
                      </div>

                      <div className="p-4 rounded-2xl bg-orange-50/30 border border-orange-100/50">
                        <div className="flex items-center gap-1.5 text-[0.62rem] font-black uppercase tracking-[0.2em] text-orange-400/80 mb-2">
                          <AlertTriangle size={10} strokeWidth={3} />
                          Root Cause / Detail
                        </div>
                        <div className="text-xs font-medium text-slate-700 leading-relaxed italic">
                          "{rootTxt}"
                        </div>
                      </div>

                      {/* Supporting Evidence */}
                      {hasSupporting && (
                        <div className="p-4 rounded-2xl bg-violet-50/30 border border-violet-100/50">
                          <div className="flex items-center gap-1.5 text-[0.62rem] font-black uppercase tracking-[0.2em] text-violet-400/80 mb-2">
                            <FileText size={10} strokeWidth={3} />
                            Supporting Evidence
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {supportingUrls.map((url, sIdx) => (
                              <a 
                                key={sIdx}
                                href={url} 
                                target="_blank" 
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-violet-50 text-violet-600 hover:bg-violet-100 transition-all duration-200 shadow-sm"
                                title={`View Supporting Evidence ${sIdx + 1}`}
                              >
                                <LinkIcon size={12} strokeWidth={2.5} />
                                <span className="text-[0.65rem] font-bold">
                                  {supportingUrls.length > 1 ? `Doc ${sIdx + 1}` : 'Document'}
                                </span>
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Background Decorative Element */}
                    <div className="absolute -right-4 -bottom-4 opacity-[0.03] pointer-events-none">
                      <FileText size={120} />
                    </div>
                  </div>
                );
              })}
              
              {data.length === 0 && (
                <div className="py-20 text-center flex flex-col items-center">
                   <div className="w-20 h-20 rounded-[32px] bg-slate-100 border border-slate-200 flex items-center justify-center mb-6 text-slate-300">
                     <AlertTriangle size={32} />
                   </div>
                   <div className="text-slate-500 font-bold text-lg">No records found</div>
                   <div className="text-slate-400 text-sm mt-1">This segment contains no detailed data.</div>
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
