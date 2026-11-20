// Booking-detail fields read from the confirmation PDF that older saved
// templates have no row for. When a template is opened in the Email Studio,
// a row is added after its "Room Type" row (cloned from it, so it keeps that
// template's styling) for every field whose merge tag isn't already in the
// template — saving then stores the rows in the template itself.
//
// Each added row carries data-booking-field="<tag>": when the PDF has no
// value for that field, the backend drops the row from the sent email
// instead of showing an empty line. Keep this list and the markup in sync
// with smtp_20_07_2026/src/api/v1/Controllers/SmtpController/smtp.controller.ts
// (EXTRA_BOOKING_ROWS / insertBookingRows).
export const EXTRA_BOOKING_ROWS: { tag: string; label: string }[] = [
  { tag: "reservation_status", label: "Reservation Status" },
  { tag: "num_rooms", label: "No. of Rooms Booked" },
  { tag: "stay_duration", label: "Total Duration of Stay" },
  { tag: "children", label: "Children Per Room" },
  { tag: "guaranteed_method", label: "Guaranteed Method" },
  { tag: "contact_number", label: "Contact Number" },
];

export const TRANSFER_NOTE_TAG = "transfer_note";

const hasTag = (html: string, tag: string) => new RegExp(`\\{\\{\\s*${tag}\\s*\\}\\}`).test(html);

// The <tr> holding {{room_type}} (never spanning into an earlier row), plus
// the spacer row after it if there is one.
const ROOM_TYPE_ROW =
  /<tr\b[^>]*>(?:(?!<tr\b)[\s\S])*?\{\{\s*room_type\s*\}\}[\s\S]*?<\/tr>(\s*<tr>\s*<td[^>]*height[^>]*>\s*<\/td>\s*<\/tr>)?/i;

export function addBookingFieldRows(html: string): string {
  if (!html) return html;

  // The "Rate Code Inclusions" row was saved with an empty value cell in
  // existing templates — point it at {{rate_inclusions}}.
  let out = hasTag(html, "rate_inclusions")
    ? html
    : html.replace(/(Rate Code Inclusions\s*<\/td>\s*<td[^>]*>)\s*(<\/td>)/i, "$1{{rate_inclusions}}$2");

  const roomTypeRow = ROOM_TYPE_ROW.exec(out);
  if (!roomTypeRow) return out;

  const rowTemplate = roomTypeRow[0];
  const label = /<td\b[^>]*>([\s\S]*?)<\/td>/i.exec(rowTemplate)?.[1] ?? "";
  const newRows = EXTRA_BOOKING_ROWS.filter(({ tag }) => !hasTag(out, tag)).map(({ tag, label: newLabel }) =>
    rowTemplate
      .replace(/^<tr\b/i, `<tr data-booking-field="${tag}"`)
      .replace(/\{\{\s*room_type\s*\}\}/, `{{${tag}}}`)
      .replace(label, label.replace(/Room\s*Type/i, newLabel))
  );
  const insertAt = roomTypeRow.index + rowTemplate.length;
  out = out.slice(0, insertAt) + newRows.join("") + out.slice(insertAt);

  // Airport-transfer note: a full-width line at the end of the booking table.
  if (!hasTag(out, TRANSFER_NOTE_TAG)) {
    const tableEnd = out.indexOf("</table>", roomTypeRow.index);
    if (tableEnd !== -1) {
      out =
        out.slice(0, tableEnd) +
        `<tr data-booking-field="${TRANSFER_NOTE_TAG}"><td colspan="2" style="padding-top:12px;font-size:13px;font-style:italic;">{{${TRANSFER_NOTE_TAG}}}</td></tr>` +
        out.slice(tableEnd);
    }
  }
  return out;
}
