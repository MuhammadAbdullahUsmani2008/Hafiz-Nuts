/**
 * HAFIZ NUTS - order sheet receiver (Google Apps Script).
 *
 * Paste this whole file into the script editor of the order Google Sheet
 * (Extensions -> Apps Script), set SECRET below, then Deploy -> New deployment
 * -> Web app (Execute as: Me, Who has access: Anyone). Full steps: SETUP.md.
 *
 * - doPost: the website sends each new order here; it becomes one sheet row.
 * - doGet : the admin page asks for the dashboard numbers (counts, sales,
 *           latest orders). The counting happens here, next to the data, so the
 *           website only passes a small result through.
 *
 * Both reject any request that does not carry the SECRET.
 *
 * ## Updating this file on an already-live sheet
 *
 * Re-pasting the whole file overwrites SECRET below with the placeholder,
 * which would silently break order logging (the checkout ignores a failed
 * save on purpose) and the admin page. Before replacing the script, copy the
 * current SECRET value out, paste this file in, then put that value straight
 * back on the line below. Deploy -> Manage deployments -> edit (pencil) icon
 * -> New version keeps the existing deployment's URL, so neither
 * ORDERS_SCRIPT_URL nor ORDERS_SECRET on Cloudflare need to change. Open the
 * admin page afterwards to confirm it still loads.
 */

// Must be identical to the ORDERS_SECRET secret set on Cloudflare.
var SECRET = "PASTE_THE_SECRET_HERE";

var SHEET_NAME = "Orders";
var TZ = "Asia/Karachi";
var HEADERS = [
  "Date", "Order No", "Name", "Phone", "City", "Address",
  "Items", "Total (PKR)", "Payment", "Notes", "Status",
];
var STATUSES = ["New", "Confirmed", "Shipped", "Delivered", "Cancelled"];

// A hand-edited or corrupted Date cell must not take the whole dashboard down
// with it - every date read from the sheet goes through this instead of a
// bare `new Date(...)`.
function safeDate_(value, fallback) {
  var date = value instanceof Date ? value : new Date(value);
  return isNaN(date.getTime()) ? fallback : date;
}
var FINISHED_LIMIT = 10; // Delivered and Cancelled orders shown on the admin page
var LIMITS = { Delivered: FINISHED_LIMIT, Cancelled: FINISHED_LIMIT }; // others: no limit

function getSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
    sheet.getRange("K2:K").setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(STATUSES, true).build()
    );
  }
  return sheet;
}

function json_(object) {
  return ContentService.createTextOutput(JSON.stringify(object))
    .setMimeType(ContentService.MimeType.JSON);
}

function text_(value, max) {
  return String(value == null ? "" : value).slice(0, max);
}

// Highest existing "HN-####" number already in the sheet, or 0 if none. Used
// only to seed the counter below the first time it runs, never on every
// order - reading every row on every order would get slower as the sheet
// grows, and the whole point of the persistent counter is not needing to.
function highestExistingOrderNumber_(sheet) {
  var last = sheet.getLastRow();
  if (last <= 1) return 0;

  var numbers = sheet.getRange(2, 2, last - 1, 1).getValues();
  var highest = 0;
  for (var i = 0; i < numbers.length; i++) {
    var match = /^HN-(\d+)$/.exec(String(numbers[i][0]));
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  return highest;
}

// Order numbers must never repeat, even if a row is later deleted (e.g. to
// remove a test order). A number derived from the sheet's current row count
// would be reused the moment the row count drops back to an old value, so the
// sequence instead lives in Script Properties - storage that survives row
// edits and deletions because it isn't part of the sheet at all.
function nextOrderNumber_(sheet) {
  var props = PropertiesService.getScriptProperties();
  var stored = props.getProperty("ORDER_SEQ");
  // First run after adding this counter: seed from the highest number
  // already in the sheet (not just the row count, which rows already
  // deleted before this ran would undercount), so no past order's number is
  // ever reissued to a new one.
  var seq = (stored === null ? highestExistingOrderNumber_(sheet) : Number(stored)) + 1;
  props.setProperty("ORDER_SEQ", String(seq));
  // Zero-padded to 4 digits up to HN-9999, then as many digits as it takes -
  // slice(-4) would instead truncate HN-10000 down to HN-0000, re-colliding
  // with the very first order.
  var digits = String(seq);
  return "HN-" + ("0000" + digits).slice(-Math.max(4, digits.length));
}

// ---- Website -> sheet: save one order -------------------------------------
function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.secret !== SECRET) return json_({ ok: false, error: "unauthorized" });

    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var sheet = getSheet_();

      // Admin page: change one order's Status.
      if (body.action === "setStatus") {
        if (STATUSES.indexOf(body.status) === -1) return json_({ ok: false, error: "bad status" });
        var last = sheet.getLastRow();
        var numbers = last > 1 ? sheet.getRange(2, 2, last - 1, 1).getValues() : [];
        for (var i = 0; i < numbers.length; i++) {
          if (String(numbers[i][0]) === String(body.orderNo)) {
            sheet.getRange(i + 2, 11).setValue(body.status);
            return json_({ ok: true });
          }
        }
        return json_({ ok: false, error: "order not found" });
      }

      var orderNo = nextOrderNumber_(sheet);
      var row = sheet.getLastRow() + 1;

      // Plain-text cells keep "0300..." phone numbers intact and stop any
      // customer-typed "=..." from being run as a spreadsheet formula.
      sheet.getRange(row, 2, 1, 10).setNumberFormat("@");
      sheet.getRange(row, 1).setNumberFormat("dd mmm yyyy, hh:mm");
      sheet.getRange(row, 8).setNumberFormat("#,##0");

      sheet.getRange(row, 1, 1, HEADERS.length).setValues([[
        new Date(),
        orderNo,
        text_(body.name, 100),
        text_(body.phone, 30),
        text_(body.city, 60),
        text_(body.address, 300),
        text_(body.items, 1000),
        Number(body.total) || 0,
        text_(body.payment, 40),
        text_(body.notes, 300),
        "New",
      ]]);
      sheet.getRange(row, 8).setNumberFormat("#,##0");
      return json_({ ok: true, orderNo: orderNo });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

// ---- Admin page -> dashboard numbers --------------------------------------
function doGet(e) {
  try {
    if (!e.parameter || e.parameter.key !== SECRET) {
      return json_({ ok: false, error: "unauthorized" });
    }
    if (e.parameter.action !== "stats") return json_({ ok: false, error: "unknown action" });

    var sheet = getSheet_();
    var last = sheet.getLastRow();
    var rows = last > 1 ? sheet.getRange(2, 1, last - 1, HEADERS.length).getValues() : [];

    var now = new Date();
    var today = Utilities.formatDate(now, TZ, "yyyy-MM-dd");
    var month = Utilities.formatDate(now, TZ, "yyyy-MM");
    var weekAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;

    var counts = { total: rows.length, today: 0, last7Days: 0, thisMonth: 0 };
    var byStatus = {};
    var revenue = { allTime: 0, thisMonth: 0 };

    rows.forEach(function (r) {
      var date = safeDate_(r[0], now);
      var status = String(r[10] || "New");
      var total = Number(r[7]) || 0;
      var day = Utilities.formatDate(date, TZ, "yyyy-MM-dd");
      var inMonth = Utilities.formatDate(date, TZ, "yyyy-MM") === month;

      byStatus[status] = (byStatus[status] || 0) + 1;
      if (day === today) counts.today++;
      if (date.getTime() >= weekAgo) counts.last7Days++;
      if (inMonth) counts.thisMonth++;
      if (status !== "Cancelled") {
        revenue.allTime += total;
        if (inMonth) revenue.thisMonth += total;
      }
    });

    // Newest first. Open orders (New, Confirmed, Shipped) are always ALL listed
    // so none get buried; finished ones (Delivered, Cancelled) keep only the
    // latest FINISHED_LIMIT. "All" = everything the status tabs show, merged.
    var recentByStatus = {};
    STATUSES.forEach(function (s) { recentByStatus[s] = []; });
    var picked = [];

    for (var i = rows.length - 1; i >= 0; i--) {
      var r = rows[i];
      var status = String(r[10] || "New");
      var bucket = recentByStatus[status];
      if (!bucket) continue; // unknown status text: ignore
      var limit = LIMITS[status];
      if (limit && bucket.length >= limit) continue;
      var date = safeDate_(r[0], new Date());
      var order = {
        date: date.toISOString(),
        orderNo: String(r[1]),
        name: String(r[2]),
        phone: String(r[3]),
        city: String(r[4]),
        items: String(r[6]),
        total: Number(r[7]) || 0,
        payment: String(r[8]),
        status: status,
      };
      bucket.push(order);
      picked.push({ row: i, order: order });
    }

    picked.sort(function (x, y) { return y.row - x.row; });
    var recent = picked.map(function (p) { return p.order; });

    return json_({
      ok: true, counts: counts, byStatus: byStatus, revenue: revenue,
      recent: recent, recentByStatus: recentByStatus,
    });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}
