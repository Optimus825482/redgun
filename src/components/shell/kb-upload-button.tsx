"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

export function KbUploadButton() {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function upload(files: File[]) {
    setBusy(true);
    let ok = 0;
    for (const f of files) {
      const fd = new FormData();
      fd.append("file", f);
      const res = await fetch("/api/upload?kb=1", { method: "POST", body: fd }).catch(() => null);
      if (res?.ok) ok++;
      else toast.error(`${f.name}: yüklenemedi`);
    }
    setBusy(false);
    if (ok) {
      toast.success(`${ok} belge bilgi tabanına eklendi`);
      router.refresh();
    }
  }

  return (
    <>
      <Button variant="primary" onClick={() => input.current?.click()} disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <Upload />} Belge yükle
      </Button>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.md"
        onChange={(e) => { if (e.target.files?.length) upload(Array.from(e.target.files)); e.target.value = ""; }}
      />
    </>
  );
}
