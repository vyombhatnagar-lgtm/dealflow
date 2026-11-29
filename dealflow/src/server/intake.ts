import { readWorkbook, RawRow, RawWorkbook, renderValidationReport, validateWorkbook } from "@/core/validation";

/** Accepts a multipart .xlsx upload OR a JSON body {creators:[...], invitations:[...]} using the template's column names. */
export async function workbookFromRequest(req: Request): Promise<RawWorkbook> {
  const ct = req.headers.get("content-type") || "";
  if (ct.includes("multipart/form-data")) {
    const form = await req.formData();
    const f = form.get("file");
    if (!(f instanceof File)) throw new Error("Attach the workbook as form field 'file'.");
    if (f.size > 5_000_000) throw new Error("File too large (max 5 MB).");
    return readWorkbook(Buffer.from(await f.arrayBuffer()));
  }
  const body = (await req.json()) as { creators?: RawRow[]; invitations?: RawRow[] };
  const mk = (rows?: RawRow[]) => {
    if (!rows) return null;
    const norm = rows.map((r, i) => {
      const o: RawRow = { __row: i + 2 };
      for (const [k, v] of Object.entries(r)) o[k.trim().toLowerCase()] = v;
      return o;
    });
    const headers = [...new Set(norm.flatMap((r) => Object.keys(r).filter((k) => k !== "__row")))];
    return { rows: norm, headers };
  };
  return { creators: mk(body.creators), invitations: mk(body.invitations) };
}

export { validateWorkbook, renderValidationReport };
