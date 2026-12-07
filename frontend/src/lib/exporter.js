import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import { rp, num, fmtDate, fmtDateTime } from "@/lib/api";

const fmt = (v, type) => {
  if (type === "money") return rp(v);
  if (type === "datetime") return fmtDateTime(v);
  if (type === "date") return fmtDate(v);
  if (type === "number") return num(v);
  return v ?? "";
};
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const GREEN = [21, 128, 61];

export function exportPDF({ title, period, columns, rows, summary, store }) {
  const doc = new jsPDF({ orientation: columns.length > 6 ? "landscape" : "portrait" });
  doc.setFontSize(14);
  doc.text(store || "TokoPOS", 14, 15);
  doc.setFontSize(11);
  doc.text(title, 14, 22);
  doc.setFontSize(9);
  doc.text(`Periode: ${period}   |   Dicetak: ${fmtDateTime(new Date().toISOString())}`, 14, 28);
  let y = 33;
  if (summary?.length) {
    autoTable(doc, {
      startY: y, head: [["Ringkasan", "Nilai"]], body: summary.map((s) => [s.label, fmt(s.value, s.type)]),
      theme: "grid", headStyles: { fillColor: GREEN }, styles: { fontSize: 9 }, tableWidth: 110, margin: { left: 14 },
    });
    y = doc.lastAutoTable.finalY + 6;
  }
  autoTable(doc, {
    startY: y, head: [columns.map((c) => c.label)],
    body: rows.map((r) => columns.map((c) => fmt(r[c.key], c.type))),
    styles: { fontSize: 8 }, headStyles: { fillColor: GREEN },
  });
  doc.save(`${slug(title)}.pdf`);
}

export function exportExcel({ title, columns, rows, summary }) {
  const data = rows.map((r) =>
    Object.fromEntries(columns.map((c) => [c.label, ["money", "number"].includes(c.type) ? Number(r[c.key] || 0) : fmt(r[c.key], c.type)]))
  );
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "Data");
  if (summary?.length) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summary.map((s) => ({ Ringkasan: s.label, Nilai: s.value }))), "Ringkasan");
  }
  XLSX.writeFile(wb, `${slug(title)}.xlsx`);
}
