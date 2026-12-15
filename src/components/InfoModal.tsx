"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { INFO_DOCS } from "@/lib/site-content";

interface InfoModalProps {
  docKey: string;
  onClose: () => void;
}

export function InfoModal({ docKey, onClose }: InfoModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const doc = INFO_DOCS[docKey];

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    el?.scrollTo({ top: 0 });
    return () => el?.close();
  }, [docKey]);

  if (!doc) return null;

  return (
    <dialog
      ref={dialog}
      className="fv-dialog fv-scroll"
      style={{ ["--fv-dialog-w" as string]: "620px" }}
      aria-labelledby="info-title"
      onCancel={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="px-5 pb-6 sm:px-6">
        <div className="flex items-start justify-between gap-3 py-4 border-b fv-rule">
          <div>
            <h2 id="info-title" className="text-lg font-semibold tracking-tight">{doc.title}</h2>
            <p className="text-xs fv-muted mt-1 leading-relaxed">{doc.lead}</p>
          </div>
          <button type="button" className="fv-icon -mr-2 shrink-0" aria-label="Закрыть" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        <div className="pt-4 space-y-4">
          {doc.sections.map((section, i) => (
            <section key={i} className="space-y-1.5">
              {section.heading && (
                <h3 className="text-[11px] font-semibold uppercase tracking-wider fv-muted">{section.heading}</h3>
              )}
              {section.paragraphs?.map((p) => (
                <p key={p} className="text-[13px] leading-relaxed text-[var(--fv-value)]">{p}</p>
              ))}
              {section.list && (
                <ul className="space-y-1">
                  {section.list.map((item) => (
                    <li key={item} className="flex gap-2 text-[13px] leading-relaxed text-[var(--fv-value)]">
                      <span className="fv-accent shrink-0">—</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      </div>
    </dialog>
  );
}
