// Booking-detail fields read from the confirmation PDF that older saved
// templates have no row for. When a template is opened in the Email Studio,
// a row is added after its "Room Type" row (cloned from it, so it keeps that
// template's styling and spacing) for every field whose merge tag isn't
// already in the template — saving then stores the rows in the template.
//
// Each added row carries data-booking-field="<tag>": when the PDF has no
// value for that field, the backend drops the row from the sent email
// instead of showing an empty line. Keep this file in sync with
// smtp_20_07_2026/src/api/v1/Controllers/SmtpController/smtp.controller.ts
// (the block between EXTRA_BOOKING_ROWS and insertBookingRows is copied).
export const EXTRA_BOOKING_ROWS: { tag: string; label: string }[] = [
  { tag: "reservation_status", label: "Reservation Status" },
  { tag: "num_rooms", label: "No. of Rooms Booked" },
  { tag: "stay_duration", label: "Total Duration of Stay" },
  { tag: "children", label: "Children Per Room" },
  { tag: "guaranteed_method", label: "Guaranteed Method" },
  { tag: "contact_number", label: "Contact Number" },
];

export const TRANSFER_NOTE_TAG = "transfer_note";

// A spacer row: no text, only empty cells ("<tr><td height="12"
// colspan="2"></td></tr>", "<tr><td style="height:12px">&nbsp;</td></tr>",
// ...). Templates differ in how they write it, so match any empty row.
export const SPACER_ROW = String.raw`<tr\b[^>]*>(?:\s|<td\b[^>]*>(?:\s|&nbsp;|&#160;| |<br\s*\/?>)*<\/td>)+<\/tr>`;

const templateHasTag = (html: string, tag: string) => new RegExp(String.raw`\{\{\s*${tag}\s*\}\}`).test(html);

export function insertBookingRows(html: string): string {
  // The <tr> holding {{room_type}} (never spanning into an earlier row),
  // plus the spacer row after it if there is one.
  const roomTypeRow = new RegExp(
    String.raw`<tr\b[^>]*>(?:(?!<tr\b)[\s\S])*?\{\{\s*room_type\s*\}\}[\s\S]*?<\/tr>((?:\s*${SPACER_ROW})?)`,
    "i"
  ).exec(html);
  if (!roomTypeRow) return html;

  const rowTemplate = roomTypeRow[0];
  // The template's spacer: the one right after Room Type, or (when rows
  // were already saved flush under Room Type) the next one in the table.
  const spacer =
    roomTypeRow[1] ||
    (new RegExp(String.raw`\s*${SPACER_ROW}`, "i").exec(html.slice(roomTypeRow.index))?.[0] ?? "");
  const label = /<td\b[^>]*>([\s\S]*?)<\/td>/i.exec(rowTemplate)?.[1] ?? "";
  // New rows are the Room Type row alone, followed by the spacer.
  const rowOnly = rowTemplate.slice(0, rowTemplate.length - (roomTypeRow[1] ?? "").length);
  let insertAt = roomTypeRow.index + rowTemplate.length;

  // Rows saved before spacers were matched sit flush against each other —
  // give each one the template's spacer back.
  // (A row body never runs past its own </tr>.)
  let out = html;
  if (spacer) {
    out = out.replace(
      new RegExp(String.raw`(<tr\b[^>]*data-booking-field="(?!${TRANSFER_NOTE_TAG}")\w+"[^>]*>(?:(?!<\/tr>)[\s\S])*<\/tr>)(?!\s*${SPACER_ROW})`, "gi"),
      `$1${spacer}`
    );
    // ...and the Room Type row too, when those rows sit right under it.
    if (!roomTypeRow[1] && /^\s*<tr\b[^>]*data-booking-field=/i.test(out.slice(insertAt))) {
      out = out.slice(0, insertAt) + spacer + out.slice(insertAt);
      insertAt += spacer.length;
    }
  }

  const newRows = EXTRA_BOOKING_ROWS.filter(({ tag }) => !templateHasTag(out, tag)).map(
    ({ tag, label: newLabel }) =>
      rowOnly
        .replace(/^<tr\b/i, `<tr data-booking-field="${tag}"`)
        .replace(/\{\{\s*room_type\s*\}\}/, `{{${tag}}}`)
        .replace(label, label.replace(/Room\s*Type/i, newLabel)) + spacer
  );
  out = out.slice(0, insertAt) + newRows.join("") + out.slice(insertAt);

  // Airport-transfer note: a full-width line at the end of the booking table.
  if (!templateHasTag(out, TRANSFER_NOTE_TAG)) {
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

// Rows only some properties show, each inserted right after the row holding
// its `after` tag (cloned from it). The Leela Ambience Gurgaon (KIDEL1)
// shows the email's recipient address as "Email Id" after Contact Number.
// Keep in sync with PROPERTY_EXTRA_ROWS / insertPropertyRows in the
// backend's smtp.controller.ts.
export const PROPERTY_EXTRA_ROWS: Record<string, { after: string; tag: string; label: string; afterLabel: RegExp }[]> = {
  KIDEL1: [{ after: "contact_number", tag: "recipient", label: "Email Id", afterLabel: /Contact\s*Number/i }],
};

export function insertPropertyRows(html: string, propertyCode?: string | null): string {
  let out = html;
  for (const { after, tag, label, afterLabel } of PROPERTY_EXTRA_ROWS[propertyCode ?? ""] ?? []) {
    if (templateHasTag(out, tag)) continue;
    const afterRow = new RegExp(
      String.raw`<tr\b[^>]*>(?:(?!<tr\b)[\s\S])*?\{\{\s*${after}\s*\}\}[\s\S]*?<\/tr>((?:\s*${SPACER_ROW})?)`,
      "i"
    ).exec(out);
    if (!afterRow) continue;
    const spacer = afterRow[1] ?? "";
    const rowOnly = afterRow[0].slice(0, afterRow[0].length - spacer.length);
    const firstCell = /<td\b[^>]*>([\s\S]*?)<\/td>/i.exec(rowOnly)?.[1] ?? "";
    const newRow =
      rowOnly
        .replace(/\s+data-booking-field="[^"]*"/i, "")
        .replace(/^<tr\b/i, `<tr data-booking-field="${tag}"`)
        .replace(new RegExp(String.raw`\{\{\s*${after}\s*\}\}`), `{{${tag}}}`)
        .replace(firstCell, firstCell.replace(afterLabel, label)) + spacer;
    const insertAt = afterRow.index + afterRow[0].length;
    out = out.slice(0, insertAt) + newRow + out.slice(insertAt);
  }
  return out;
}

// Reservation Status is the first booking-detail row, above Guest Name (all
// properties). Rows added above land after Room Type, so it's moved — with
// its spacer row — just before the "Guest Name" row. The greeting ("Dear
// {{guest_name}}") also has the tag, so only a single table row that also
// carries the "Guest Name" label counts. A no-op once it's already above.
// Keep in sync with moveReservationStatusFirst in the backend's
// smtp.controller.ts.
const singleRow = (tag: string) =>
  String.raw`<tr\b[^>]*>(?:(?!<\/?tr\b)[\s\S])*?\{\{\s*${tag}\s*\}\}(?:(?!<\/?tr\b)[\s\S])*?<\/tr>`;

export function moveReservationStatusFirst(html: string): string {
  const findGuestRow = (s: string) =>
    [...s.matchAll(new RegExp(singleRow("guest_name"), "gi"))].find((m) => /Guest\s*Name/i.test(m[0]));
  const statusRow = new RegExp(`${singleRow("reservation_status")}(?:\\s*${SPACER_ROW})?`, "i").exec(html);
  const guestRow = findGuestRow(html);
  if (!statusRow || !guestRow || statusRow.index < (guestRow.index ?? 0)) return html;

  const withoutStatus = html.slice(0, statusRow.index) + html.slice(statusRow.index + statusRow[0].length);
  const guestAt = findGuestRow(withoutStatus)?.index;
  if (guestAt === undefined) return html;
  return withoutStatus.slice(0, guestAt) + statusRow[0].trim() + withoutStatus.slice(guestAt);
}

export function addBookingFieldRows(html: string, propertyCode?: string | null): string {
  if (!html) return html;
  // The "Rate Code Inclusions" row was saved with an empty value cell in
  // existing templates — point it at {{rate_inclusions}}.
  const withInclusions = templateHasTag(html, "rate_inclusions")
    ? html
    : html.replace(/(Rate Code Inclusions\s*<\/td>\s*<td[^>]*>)\s*(<\/td>)/i, "$1{{rate_inclusions}}$2");
  return moveReservationStatusFirst(insertPropertyRows(insertBookingRows(withInclusions), propertyCode));
}
