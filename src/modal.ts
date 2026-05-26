import { App, Modal, Notice, Setting } from "obsidian";
import qrcode from "qrcode-generator";

export class QrModal extends Modal {
  private payload: string;
  private vaultName: string;
  private noteCount: number;

  constructor(app: App, payload: string, vaultName: string, noteCount: number) {
    super(app);
    this.payload = payload;
    this.vaultName = vaultName;
    this.noteCount = noteCount;
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("spectacles-sync-modal");
    this.modalEl.addClass("spectacles-sync-qr-modal");

    contentEl.createEl("p", {
      text: "Scan this with your Spectacles",
      cls: "spectacles-sync-subtitle",
    });

    // "L" error-correction = fewer modules = larger modules (easier for a low-res camera).
    const qr = qrcode(0, "L");
    qr.addData(this.payload);
    qr.make();
    const img = contentEl.createEl("img", { cls: "spectacles-sync-qr" });
    img.src = qr.createDataURL(16, 4);

    contentEl.createEl("p", {
      text: `${this.vaultName} · ${this.noteCount} notes`,
      cls: "spectacles-sync-meta",
    });

    const buttons = contentEl.createDiv({ cls: "spectacles-sync-buttons" });

    const copyBtn = buttons.createEl("button", { text: "Copy pairing code" });
    copyBtn.addEventListener("click", async () => {
      await navigator.clipboard.writeText(this.payload);
      new Notice("Pairing code copied to clipboard");
    });

    const doneBtn = buttons.createEl("button", { text: "Done", cls: "mod-cta" });
    doneBtn.addEventListener("click", () => this.close());
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

export class ConfirmModal extends Modal {
  private title: string;
  private body: string;
  private confirmText: string;
  private onConfirm: () => void;

  constructor(
    app: App,
    opts: { title: string; body: string; confirmText: string; onConfirm: () => void }
  ) {
    super(app);
    this.title = opts.title;
    this.body = opts.body;
    this.confirmText = opts.confirmText;
    this.onConfirm = opts.onConfirm;
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl("h3", { text: this.title });
    contentEl.createEl("p", { text: this.body });

    new Setting(contentEl)
      .addButton((btn) => btn.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((btn) =>
        btn
          .setButtonText(this.confirmText)
          .setWarning()
          .onClick(() => {
            this.close();
            this.onConfirm();
          })
      );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
