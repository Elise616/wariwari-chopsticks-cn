class ShareCard {
  constructor() {
    this.lastBlob = null;
    this.lastUrl = null;
  }

  generate(glCanvas, info) {
    const W = 800;
    const H = 1000;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');

    // Copy center crop of the WebGL canvas (which already has the sunburst + 3D chopsticks)
    const gw = glCanvas.width;
    const gh = glCanvas.height;
    const targetAspect = W / H;
    const srcAspect = gw / gh;
    let sx = 0;
    let sy = 0;
    let sw = gw;
    let sh = gh;
    if (srcAspect > targetAspect) {
      sw = gh * targetAspect;
      sx = (gw - sw) * 0.5;
    } else {
      sh = gw / targetAspect;
      sy = (gh - sh) * 0.5;
    }
    ctx.drawImage(glCanvas, sx, sy, sw, sh, 0, 0, W, H);

    // Top gradient for crisp text contrast
    const topGrad = ctx.createLinearGradient(0, 0, 0, 290);
    topGrad.addColorStop(0, 'rgba(14, 9, 7, 0.72)');
    topGrad.addColorStop(1, 'rgba(14, 9, 7, 0)');
    ctx.fillStyle = topGrad;
    ctx.fillRect(0, 0, W, 290);

    // Bottom gradient for footer branding
    const botGrad = ctx.createLinearGradient(0, H - 170, 0, H);
    botGrad.addColorStop(0, 'rgba(14, 9, 7, 0)');
    botGrad.addColorStop(1, 'rgba(14, 9, 7, 0.78)');
    ctx.fillStyle = botGrad;
    ctx.fillRect(0, H - 170, W, 170);

    ctx.textAlign = 'center';

    // Caption
    ctx.font = '700 26px "ZCOOL XiaoWei", "Noto Serif SC", serif';
    ctx.fillStyle = info.isVictory ? '#f2c14e' : '#ff9a80';
    ctx.fillText(info.caption, W * 0.5, 68);

    // Headline score
    ctx.font = '700 72px "ZCOOL XiaoWei", "Noto Serif SC", serif';
    ctx.fillStyle = info.isVictory ? '#f2c14e' : '#f7f1e3';
    ctx.fillText(info.headline, W * 0.5, 148);

    // Time pill
    ctx.font = '700 22px "ZCOOL XiaoWei", "Noto Serif SC", serif';
    const timeMetrics = ctx.measureText(info.timeText);
    const pillW = Math.max(260, timeMetrics.width + 48);
    const pillX = (W - pillW) * 0.5;
    const pillY = 174;
    ctx.fillStyle = 'rgba(20, 14, 10, 0.62)';
    this._roundRect(ctx, pillX, pillY, pillW, 40, 20);
    ctx.fill();
    ctx.strokeStyle = 'rgba(247, 241, 227, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#f7f1e3';
    ctx.fillText(info.timeText, W * 0.5, 202);

    // Detail line
    ctx.font = '700 22px "ZCOOL XiaoWei", "Noto Serif SC", serif';
    ctx.fillStyle = 'rgba(247, 241, 227, 0.92)';
    ctx.fillText(info.detailText, W * 0.5, 252);

    // Footer title & tag
    ctx.textAlign = 'left';
    ctx.font = '700 34px "ZCOOL XiaoWei", "Noto Serif SC", serif';
    ctx.fillStyle = '#f7f1e3';
    ctx.fillText('掰掰一次性筷', 40, H - 44);

    ctx.textAlign = 'right';
    ctx.font = '500 20px "ZCOOL XiaoWei", "Noto Serif SC", serif';
    ctx.fillStyle = 'rgba(247, 241, 227, 0.72)';
    ctx.fillText('50:50 完美掰筷挑战', W - 40, H - 46);

    return new Promise((resolve) => {
      c.toBlob((blob) => {
        if (this.lastUrl) URL.revokeObjectURL(this.lastUrl);
        this.lastBlob = blob;
        this.lastUrl = URL.createObjectURL(blob);
        resolve(this.lastUrl);
      }, 'image/png');
    });
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  download() {
    if (!this.lastUrl) return;
    const a = document.createElement('a');
    a.href = this.lastUrl;
    a.download = `掰掰一次性筷-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async copyToClipboard() {
    if (!this.lastBlob) return false;
    if (!navigator.clipboard || !window.ClipboardItem) return false;
    try {
      await navigator.clipboard.write([
        new window.ClipboardItem({ 'image/png': this.lastBlob })
      ]);
      return true;
    } catch {
      return false;
    }
  }
}

window.ShareCard = ShareCard;
