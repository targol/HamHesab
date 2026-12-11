import { Group, SuggestedSettlement } from '../types';
import { formatCurrency, formatPersianDate } from './formatters';

export interface RenderedSettlementImage {
  blob: Blob;
  file: File;
  fileName: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

async function ensurePersianFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.allSettled([
      document.fonts.load('400 18px Vazirmatn'),
      document.fonts.load('600 18px Vazirmatn'),
      document.fonts.load('700 22px Vazirmatn'),
      document.fonts.load('800 28px Vazirmatn'),
    ]);
    await document.fonts.ready;
  } catch {
    // Proceed cleanly if Font Loading API throws
  }
}

/**
 * Renders a sleek, high-DPI minimalist Persian settlement summary PNG card
 * suitable for sharing on WhatsApp and Telegram.
 */
export async function renderSettlementSummaryPng(
  group: Group,
  settlements: SuggestedSettlement[],
  totalGroupExpenseBase: number
): Promise<RenderedSettlementImage> {
  await ensurePersianFontsLoaded();

  const SCALE = 2; // High-DPI Retina export (1080px crisp PNG)
  const W = 540;
  const OUTER_PAD = 24;
  const CARD_X = OUTER_PAD;
  const CARD_Y = OUTER_PAD;
  const CARD_W = W - OUTER_PAD * 2;
  const INNER_PAD = 26;
  const CONTENT_W = CARD_W - INNER_PAD * 2;

  const ROW_H = 68;
  const ROW_GAP = 10;
  const listHeight =
    settlements.length === 0
      ? 78
      : settlements.length * ROW_H + (settlements.length - 1) * ROW_GAP;

  const HEADER_H = 98;
  const TOTAL_BOX_H = 82;
  const SECTION_TITLE_H = 34;
  const FOOTER_H = 54;

  const CARD_H =
    6 + // top accent strip
    INNER_PAD +
    HEADER_H +
    16 +
    TOTAL_BOX_H +
    22 +
    SECTION_TITLE_H +
    listHeight +
    24 +
    FOOTER_H;

  const H = CARD_H + OUTER_PAD * 2;

  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('مرورگر امکان ساخت تصویر را ندارد.');
  }

  ctx.scale(SCALE, SCALE);
  ctx.direction = 'rtl';
  ctx.textBaseline = 'middle';

  const FONT_FAMILY = '"Vazirmatn", Tahoma, system-ui, sans-serif';

  // Background canvas (warm stone)
  ctx.fillStyle = '#f5f5f4';
  ctx.fillRect(0, 0, W, H);

  // Soft card shadow + crisp white surface
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.07)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  drawRoundedRect(ctx, CARD_X, CARD_Y, CARD_W, CARD_H, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  // Clip card interior so top teal accent bar aligns cleanly with rounded corners
  ctx.save();
  drawRoundedRect(ctx, CARD_X, CARD_Y, CARD_W, CARD_H, 24);
  ctx.clip();
  ctx.fillStyle = '#0d9488';
  ctx.fillRect(CARD_X, CARD_Y, CARD_W, 6);
  ctx.restore();

  // Subtle hairline card border
  drawRoundedRect(ctx, CARD_X + 0.5, CARD_Y + 0.5, CARD_W - 1, CARD_H - 1, 24);
  ctx.strokeStyle = '#e7e5e4';
  ctx.lineWidth = 1;
  ctx.stroke();

  const rightX = CARD_X + CARD_W - INNER_PAD;
  const leftX = CARD_X + INNER_PAD;
  let y = CARD_Y + 6 + INNER_PAD;

  // Brand mark (right) + Date (left)
  ctx.font = `700 13px ${FONT_FAMILY}`;
  ctx.fillStyle = '#0d9488';
  ctx.textAlign = 'right';
  ctx.fillText('هم‌حساب · خلاصه تسویه', rightX, y + 10);

  ctx.font = `500 12px ${FONT_FAMILY}`;
  ctx.fillStyle = '#78716c';
  ctx.textAlign = 'left';
  ctx.fillText(formatPersianDate(new Date().toISOString()), leftX, y + 10);

  // Group Name
  ctx.font = `800 24px ${FONT_FAMILY}`;
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'right';
  const groupTitle = truncateText(ctx, group.name, CONTENT_W);
  ctx.fillText(groupTitle, rightX, y + 48);

  // Subtle metadata line (members count + base currency)
  ctx.font = `500 12px ${FONT_FAMILY}`;
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'right';
  const activeCount = group.members.filter((m) => !m.isArchived).length;
  ctx.fillText(
    `${activeCount} عضو · ارز پایه ${group.baseCurrency}`,
    rightX,
    y + 78
  );

  y += HEADER_H + 16;

  // Total Group Expenses Box
  drawRoundedRect(ctx, leftX, y, CONTENT_W, TOTAL_BOX_H, 16);
  ctx.fillStyle = '#f0fdfa';
  ctx.fill();
  ctx.strokeStyle = '#ccfbf1';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.font = `600 12px ${FONT_FAMILY}`;
  ctx.fillStyle = '#0f766e';
  ctx.textAlign = 'right';
  ctx.fillText('جمع کل هزینه‌ها', rightX - 18, y + 26);

  ctx.font = `800 22px ${FONT_FAMILY}`;
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'right';
  const totalText = truncateText(
    ctx,
    formatCurrency(totalGroupExpenseBase, group.baseCurrency),
    CONTENT_W - 36
  );
  ctx.fillText(totalText, rightX - 18, y + 56);

  y += TOTAL_BOX_H + 22;

  // Section Header: Settlements
  ctx.font = `700 14px ${FONT_FAMILY}`;
  ctx.fillStyle = '#334155';
  ctx.textAlign = 'right';
  ctx.fillText('واریزی‌های تسویه', rightX, y + 12);

  y += SECTION_TITLE_H;

  if (settlements.length === 0) {
    drawRoundedRect(ctx, leftX, y, CONTENT_W, 78, 16);
    ctx.fillStyle = '#ecfdf5';
    ctx.fill();
    ctx.strokeStyle = '#a7f3d0';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.font = `700 16px ${FONT_FAMILY}`;
    ctx.fillStyle = '#047857';
    ctx.textAlign = 'center';
    ctx.fillText('✓  همه حساب‌ها تسویه است', W / 2, y + 39);

    y += 78;
  } else {
    for (let i = 0; i < settlements.length; i++) {
      const s = settlements[i];
      drawRoundedRect(ctx, leftX, y, CONTENT_W, ROW_H, 14);
      ctx.fillStyle = '#fafaf9';
      ctx.fill();
      ctx.strokeStyle = '#e7e5e4';
      ctx.lineWidth = 1;
      ctx.stroke();

      const amountLabel = formatCurrency(s.amountBase, group.baseCurrency);
      ctx.font = `800 15px ${FONT_FAMILY}`;
      const amountWidth = Math.min(
        ctx.measureText(amountLabel).width + 16,
        CONTENT_W * 0.44
      );
      const namesMaxWidth = CONTENT_W - amountWidth - 34;

      // Top line (right): Debtor -> Creditor
      ctx.font = `700 14px ${FONT_FAMILY}`;
      const transferLine = truncateText(
        ctx,
        `${s.fromMemberName}  ←  ${s.toMemberName}`,
        namesMaxWidth
      );
      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'right';
      ctx.fillText(transferLine, rightX - 16, y + 25);

      // Sub-label (right): small role hint
      ctx.font = `500 11px ${FONT_FAMILY}`;
      ctx.fillStyle = '#78716c';
      ctx.textAlign = 'right';
      ctx.fillText(
        truncateText(ctx, `از ${s.fromMemberName} به ${s.toMemberName}`, namesMaxWidth),
        rightX - 16,
        y + 48
      );

      // Amount (left)
      ctx.font = `800 15px ${FONT_FAMILY}`;
      ctx.fillStyle = '#0f766e';
      ctx.textAlign = 'left';
      ctx.fillText(
        truncateText(ctx, amountLabel, amountWidth),
        leftX + 16,
        y + ROW_H / 2
      );

      y += ROW_H + (i < settlements.length - 1 ? ROW_GAP : 0);
    }
  }

  y += 24;

  // Footer hairline divider
  ctx.beginPath();
  ctx.moveTo(leftX, y);
  ctx.lineTo(rightX, y);
  ctx.strokeStyle = '#f1f5f9';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Footer Brand Caption
  ctx.font = `600 12px ${FONT_FAMILY}`;
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'center';
  ctx.fillText('محاسبه‌شده با هم‌حساب', W / 2, y + 28);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('خطا در تولید تصویر خلاصه.'))),
      'image/png',
      1
    );
  });

  const safeSlug = group.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'group';
  const fileName = `hamhesab-settlement-${safeSlug}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });

  return { blob, file, fileName };
}
