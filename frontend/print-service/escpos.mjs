/**
 * Single ESC/POS printer-command module and emulator (D-040, D-059).
 *
 * Targets the common Epson / Xprinter / Rongta ESC/POS subset on 58 mm (32 cols) and
 * 80 mm (48 cols) thermal printers. Launch receipts print in English ASCII text; Bangla
 * receipt image printing arrives after launch (D-040).
 */

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

/** Columns per paper width for standard Font A (12x24). */
export const PAPER_COLUMNS = {
  "58mm": 32,
  "80mm": 48,
};

/** Low-level ESC/POS byte sequences kept in one place (D-059). */
export const COMMANDS = {
  INIT: [ESC, 0x40],
  ALIGN_LEFT: [ESC, 0x61, 0x00],
  ALIGN_CENTER: [ESC, 0x61, 0x01],
  ALIGN_RIGHT: [ESC, 0x61, 0x02],
  BOLD_ON: [ESC, 0x45, 0x01],
  BOLD_OFF: [ESC, 0x45, 0x00],
  SIZE_NORMAL: [GS, 0x21, 0x00],
  SIZE_DOUBLE_HEIGHT: [GS, 0x21, 0x01],
  /** Partial cut after feeding (GS V 66 0). */
  CUT_PARTIAL: [GS, 0x56, 0x42, 0x00],
  /** Cash drawer kick on pin 2 (ESC p 0 25 250). */
  DRAWER_KICK: [ESC, 0x70, 0x00, 0x19, 0xfa],
};

export function normalizePaperWidth(width) {
  return width === "58" || width === "58mm" ? "58mm" : "80mm";
}

export function columnsForWidth(width) {
  return PAPER_COLUMNS[normalizePaperWidth(width)];
}

/** Keeps English printable ASCII (0x20-0x7E) so thermal printers never garble text (D-040). */
export function toPrintableAscii(value) {
  if (!value) return "";
  return String(value)
    .replace(/\r\n?/g, "\n")
    .replace(/৳/g, "Tk ")
    .replace(/[–—−]/g, "-")
    .replace(/[^\x20-\x7e\n]/g, "?");
}

function encodeAscii(text) {
  const clean = toPrintableAscii(text);
  const bytes = [];
  for (let i = 0; i < clean.length; i += 1) {
    bytes.push(clean.charCodeAt(i) & 0x7f);
  }
  return bytes;
}

function wrapText(text, width) {
  const out = [];
  for (const rawLine of toPrintableAscii(text).split("\n")) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      out.push("");
      continue;
    }
    let current = "";
    for (const word of trimmed.split(/\s+/)) {
      if (word.length > width) {
        if (current) {
          out.push(current);
          current = "";
        }
        for (let i = 0; i < word.length; i += width) {
          out.push(word.slice(i, i + width));
        }
        continue;
      }
      if (!current) {
        current = word;
      } else if (current.length + 1 + word.length <= width) {
        current = `${current} ${word}`;
      } else {
        out.push(current);
        current = word;
      }
    }
    if (current) out.push(current);
  }
  return out;
}

function formatPair(left, right, width) {
  const cleanLeft = toPrintableAscii(left).replace(/\n/g, " ");
  const cleanRight = toPrintableAscii(right).replace(/\n/g, " ");
  if (cleanLeft.length + 1 + cleanRight.length <= width) {
    const spaces = width - cleanLeft.length - cleanRight.length;
    return `${cleanLeft}${" ".repeat(spaces)}${cleanRight}`;
  }
  const maxLeft = Math.max(1, width - cleanRight.length - 1);
  const truncated = cleanLeft.slice(0, maxLeft);
  const spaces = Math.max(1, width - truncated.length - cleanRight.length);
  return `${truncated}${" ".repeat(spaces)}${cleanRight}`;
}

function isPositiveMoney(value) {
  if (!value) return false;
  const num = Number(value);
  return Number.isFinite(num) && num > 0;
}

function trimQty(qty) {
  if (!qty) return "0";
  const text = String(qty);
  return text.includes(".") ? text.replace(/\.?0+$/, "") || "0" : text;
}

/**
 * Native ESC/POS QR code (Model 2, GS ( k).
 * Works across Epson TM, Xprinter XP and Rongta RP thermal printers (D-040).
 */
export function buildQrCommands(payload) {
  const data = encodeAscii(payload);
  if (data.length === 0) return [];
  const storeLen = data.length + 3;
  const pL = storeLen & 0xff;
  const pH = (storeLen >> 8) & 0xff;
  return [
    // Function 165: select QR model 2
    GS,
    0x28,
    0x6b,
    0x04,
    0x00,
    0x31,
    0x41,
    0x32,
    0x00,
    // Function 167: module size 5
    GS,
    0x28,
    0x6b,
    0x03,
    0x00,
    0x31,
    0x43,
    0x05,
    // Function 169: error correction level M (49)
    GS,
    0x28,
    0x6b,
    0x03,
    0x00,
    0x31,
    0x45,
    0x31,
    // Function 180: store symbol data
    GS,
    0x28,
    0x6b,
    pL,
    pH,
    0x31,
    0x50,
    0x30,
    ...data,
    // Function 181: print symbol
    GS,
    0x28,
    0x6b,
    0x03,
    0x00,
    0x31,
    0x51,
    0x30,
  ];
}

/** Cash drawer kick bytes alone (`ESC p 0 25 250`). */
export function buildDrawerKickBytes() {
  return new Uint8Array([...COMMANDS.INIT, ...COMMANDS.DRAWER_KICK]);
}

/**
 * Encodes a `ReceiptOut` payload (API.md 4.9 / D-099) into raw ESC/POS bytes for
 * 58 mm or 80 mm thermal printers.
 */
export function buildReceiptBytes(receipt, options = {}) {
  const paperWidth = normalizePaperWidth(options.paperWidth ?? receipt?.template?.paper_width);
  const cols = columnsForWidth(paperWidth);
  const openDrawer = Boolean(options.openDrawer);
  const cut = options.cut !== false;
  const bytes = [];

  const push = (arr) => {
    for (let i = 0; i < arr.length; i += 1) bytes.push(arr[i]);
  };
  const line = (text = "") => {
    push(encodeAscii(text));
    bytes.push(LF);
  };
  const hr = (char = "-") => line(char.repeat(cols));

  push(COMMANDS.INIT);

  // Header block (centered)
  push(COMMANDS.ALIGN_CENTER);
  if (receipt.template?.header_text) {
    for (const l of wrapText(receipt.template.header_text, cols)) line(l);
  }
  push(COMMANDS.BOLD_ON);
  push(COMMANDS.SIZE_DOUBLE_HEIGHT);
  for (const l of wrapText(receipt.shop?.name || "POS", cols)) line(l);
  push(COMMANDS.SIZE_NORMAL);
  push(COMMANDS.BOLD_OFF);

  if (receipt.branch?.name) {
    for (const l of wrapText(receipt.branch.name, cols)) line(l);
  }
  if (receipt.branch?.address || receipt.shop?.address) {
    for (const l of wrapText(receipt.branch?.address || receipt.shop?.address, cols)) line(l);
  }
  if (receipt.branch?.phone || receipt.shop?.phone) {
    line(`Tel: ${receipt.branch?.phone || receipt.shop?.phone}`);
  }
  if (receipt.shop?.bin_number) {
    line(`BIN: ${receipt.shop.bin_number}`);
  }

  if (receipt.buyer) {
    push(COMMANDS.BOLD_ON);
    line("TAX INVOICE (MUSHAK 6.3)");
    push(COMMANDS.BOLD_OFF);
  }
  if (receipt.is_duplicate) {
    push(COMMANDS.BOLD_ON);
    line("*** DUPLICATE COPY ***");
    push(COMMANDS.BOLD_OFF);
  }
  if (receipt.status === "voided") {
    push(COMMANDS.BOLD_ON);
    line("*** VOIDED ***");
    push(COMMANDS.BOLD_OFF);
  }

  // Metadata (left aligned)
  push(COMMANDS.ALIGN_LEFT);
  hr("-");
  line(formatPair(`Bill: ${receipt.bill_no}`, receipt.register_name || "", cols));
  line(`Date: ${receipt.sold_at || ""}`);
  line(`Cashier: ${receipt.cashier_name || ""}`);
  if (receipt.customer?.name) {
    const cust = receipt.customer.phone
      ? `${receipt.customer.name} (${receipt.customer.phone})`
      : receipt.customer.name;
    for (const l of wrapText(`Customer: ${cust}`, cols)) line(l);
  }
  if (receipt.buyer) {
    if (receipt.buyer.name) {
      for (const l of wrapText(`Buyer: ${receipt.buyer.name}`, cols)) line(l);
    }
    if (receipt.buyer.bin) line(`Buyer BIN: ${receipt.buyer.bin}`);
    if (receipt.buyer.address) {
      for (const l of wrapText(`Addr: ${receipt.buyer.address}`, cols)) line(l);
    }
  }

  // Items
  hr("-");
  line(formatPair("Item", "Amount", cols));
  hr("-");
  for (const item of receipt.lines ?? []) {
    for (const l of wrapText(item.name || "", cols)) line(l);
    const detail = `  ${trimQty(item.quantity)} ${item.unit} x ${item.unit_price}`;
    line(formatPair(detail, item.line_total, cols));
    if (isPositiveMoney(item.discount)) {
      line(formatPair("  Discount", `-${item.discount}`, cols));
    }
  }

  // Totals
  hr("-");
  const totals = receipt.totals ?? {};
  line(formatPair("Subtotal", totals.subtotal ?? "0.00", cols));
  if (isPositiveMoney(totals.discount_total)) {
    line(formatPair("Discount", `-${totals.discount_total}`, cols));
  }
  if (isPositiveMoney(totals.sd_total)) {
    line(formatPair("SD", totals.sd_total, cols));
  }
  if (isPositiveMoney(totals.tax_total)) {
    line(formatPair("VAT", totals.tax_total, cols));
  }
  if (isPositiveMoney(totals.service_charge)) {
    line(formatPair("Service Charge", totals.service_charge, cols));
  }
  hr("=");
  push(COMMANDS.BOLD_ON);
  line(formatPair("TOTAL", `Tk ${totals.grand_total ?? "0.00"}`, cols));
  push(COMMANDS.BOLD_OFF);
  hr("=");

  // Payments
  for (const payment of receipt.payments ?? []) {
    const label = String(payment.method || "").toUpperCase();
    line(formatPair(label, payment.amount, cols));
    if (payment.tendered && payment.tendered !== payment.amount) {
      line(formatPair("  Tendered", payment.tendered, cols));
    }
    if (payment.transaction_ref) {
      line(`  TrxID: ${payment.transaction_ref}`);
    }
  }
  if (isPositiveMoney(receipt.change_given)) {
    line(formatPair("Change", receipt.change_given, cols));
  }
  if (isPositiveMoney(totals.due_amount)) {
    line(formatPair("Due", totals.due_amount, cols));
  }

  // VAT summary
  if ((receipt.tax_breakdown ?? []).length > 0) {
    hr("-");
    line("VAT Breakdown:");
    for (const row of receipt.tax_breakdown) {
      line(formatPair(`VAT ${row.rate}% (on ${row.taxable})`, row.tax, cols));
    }
  }

  // QR code
  if (receipt.template?.show_qr && receipt.qr_payload) {
    bytes.push(LF);
    push(COMMANDS.ALIGN_CENTER);
    push(buildQrCommands(receipt.qr_payload));
    bytes.push(LF);
  }

  // Footer
  if (receipt.template?.footer_text) {
    push(COMMANDS.ALIGN_CENTER);
    for (const l of wrapText(receipt.template.footer_text, cols)) line(l);
  }

  // Feed lines so paper clears tear/cutter blade
  bytes.push(LF, LF, LF);
  if (cut) push(COMMANDS.CUT_PARTIAL);
  if (openDrawer) push(COMMANDS.DRAWER_KICK);

  return new Uint8Array(bytes);
}

/** Builds a diagnostic test print receipt for PG-43 Hardware settings. */
export function buildTestPrintBytes(options = {}) {
  const paperWidth = normalizePaperWidth(options.paperWidth);
  const cols = columnsForWidth(paperWidth);
  const sample = {
    shop: {
      name: options.shopName || "POS PRINTER TEST",
      name_bn: "",
      bin_number: "000000000-0000",
      phone: "",
      email: "",
      address: `${paperWidth} (${cols} columns)`,
      vat_regime: "standard",
    },
    branch: {
      name: "Test Counter",
      name_bn: "",
      bin_number: "",
      phone: "",
      email: "",
      address: "",
    },
    buyer: null,
    template: {
      paper_width: paperWidth,
      header_text: "Hardware Self-Test",
      footer_text: "Printer, QR and cutter OK",
      show_qr: true,
      logo_url: null,
      layout: {},
    },
    bill_no: "TEST-0001",
    status: "completed",
    sold_at: options.timestamp || "2026-12-17 12:00",
    cashier_name: "Test User",
    register_name: "Counter 1",
    customer: null,
    lines: [
      {
        name: "Test Item 1",
        name_bn: "",
        quantity: "1",
        unit: "pcs",
        unit_price: "100.00",
        discount: "0.00",
        sd_amount: "0.00",
        tax_rate_percent: "0.00",
        tax_amount: "0.00",
        line_total: "100.00",
      },
    ],
    totals: {
      subtotal: "100.00",
      discount_total: "0.00",
      sd_total: "0.00",
      tax_total: "0.00",
      service_charge: "0.00",
      grand_total: "100.00",
      paid_total: "100.00",
      due_amount: "0.00",
    },
    sd_total: "0.00",
    tax_breakdown: [],
    payments: [{ method: "cash", amount: "100.00", tendered: "100.00", transaction_ref: "" }],
    change_given: "0.00",
    qr_payload: "POS-TEST-OK",
    is_duplicate: false,
    print_count: 1,
  };
  return buildReceiptBytes(sample, {
    paperWidth,
    openDrawer: Boolean(options.openDrawer),
    cut: true,
  });
}

/**
 * ESC/POS Printer Emulator (D-059): parses raw printer bytes back into rendered text lines,
 * QR payloads, paper cuts and cash drawer kicks for verification without a real printer.
 */
export function emulateEscPos(bytes, paperWidth = "80mm") {
  const width = normalizePaperWidth(paperWidth);
  const cols = columnsForWidth(width);
  const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);

  let align = 0;
  let currentLine = "";
  const lines = [];
  const qrPayloads = [];
  let pendingQr = "";
  let cutCount = 0;
  let drawerKickCount = 0;

  const flushLine = () => {
    let rendered = currentLine;
    if (align === 1 && rendered.length < cols) {
      const pad = Math.floor((cols - rendered.length) / 2);
      rendered = `${" ".repeat(pad)}${rendered}`;
    } else if (align === 2 && rendered.length < cols) {
      rendered = `${" ".repeat(cols - rendered.length)}${rendered}`;
    }
    lines.push(rendered);
    currentLine = "";
  };

  let i = 0;
  while (i < input.length) {
    const b = input[i];

    // ESC sequences
    if (b === ESC && i + 1 < input.length) {
      const cmd = input[i + 1];
      if (cmd === 0x40) {
        // ESC @ (init)
        align = 0;
        i += 2;
        continue;
      }
      if (cmd === 0x61 && i + 2 < input.length) {
        // ESC a n (align)
        align = input[i + 2];
        i += 3;
        continue;
      }
      if (cmd === 0x45 && i + 2 < input.length) {
        // ESC E n (bold)
        i += 3;
        continue;
      }
      if (cmd === 0x70 && i + 4 < input.length) {
        // ESC p m t1 t2 (cash drawer kick)
        drawerKickCount += 1;
        i += 5;
        continue;
      }
      i += 2;
      continue;
    }

    // GS sequences
    if (b === GS && i + 1 < input.length) {
      const cmd = input[i + 1];
      if (cmd === 0x21 && i + 2 < input.length) {
        // GS ! n (character size)
        i += 3;
        continue;
      }
      if (cmd === 0x56 && i + 2 < input.length) {
        // GS V m [n] (cut)
        cutCount += 1;
        const m = input[i + 2];
        i += m === 65 || m === 66 ? 4 : 3;
        continue;
      }
      if (cmd === 0x28 && input[i + 2] === 0x6b && i + 6 < input.length) {
        // GS ( k pL pH cn fn ...
        const pL = input[i + 3];
        const pH = input[i + 4];
        const len = pL + (pH << 8);
        const cn = input[i + 5];
        const fn = input[i + 6];
        if (cn === 0x31 && fn === 0x50) {
          // Store QR data (starts at i + 8)
          const dataBytes = input.slice(i + 8, i + 5 + len);
          pendingQr = Array.from(dataBytes, (code) => String.fromCharCode(code)).join("");
        } else if (cn === 0x31 && fn === 0x51) {
          // Print stored QR
          if (pendingQr) {
            qrPayloads.push(pendingQr);
            lines.push(`[QR: ${pendingQr}]`);
            pendingQr = "";
          }
        }
        i += 5 + len;
        continue;
      }
      i += 2;
      continue;
    }

    if (b === LF) {
      flushLine();
      i += 1;
      continue;
    }

    if (b >= 0x20 && b <= 0x7e) {
      currentLine += String.fromCharCode(b);
    }
    i += 1;
  }

  if (currentLine.length > 0) flushLine();

  return {
    paperWidth: width,
    columns: cols,
    lines,
    text: lines.join("\n"),
    qrPayloads,
    cutCount,
    drawerKickCount,
    byteLength: input.length,
  };
}
