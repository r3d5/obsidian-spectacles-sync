import { App, Modal, Plugin, PluginSettingTab, Setting } from "obsidian";

export interface Settings {
  backendUrl: string;
  password: string;
  autoSyncOnSave: boolean;
  syncFullBody: boolean;
  excludeFolders: string[];
  excludeTags: string[];
  lastSyncAt: number | null;
}

export const DEFAULT_SETTINGS: Settings = {
  backendUrl: "https://spectacles-sync-backend-production.up.railway.app",
  password: "",
  autoSyncOnSave: false,
  syncFullBody: false,
  excludeFolders: [],
  excludeTags: [],
  lastSyncAt: null,
};

export interface SpectaclesSyncPluginLike {
  settings: Settings;
  saveSettings(): Promise<void>;
  syncVault(): Promise<void>;
  deleteRemoteData(): Promise<void>;
}

export class SpectaclesSyncSettingTab extends PluginSettingTab {
  private plugin: SpectaclesSyncPluginLike;

  constructor(app: App, plugin: SpectaclesSyncPluginLike & Plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    const s = this.plugin.settings;
    containerEl.empty();

    new Setting(containerEl)
      .setName("Password")
      .setDesc(
        "Encrypts your vault end-to-end. Type the SAME password on Spectacles to view it. " +
          "The backend never sees it — so use a strong one, and note it can't be recovered if lost."
      )
      .addText((txt) => {
        txt.inputEl.type = "password";
        txt.setPlaceholder("choose a strong password");
        txt.setValue(s.password);
        txt.onChange(async (v) => {
          s.password = v;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Sync now")
      .setDesc("Encrypt the vault graph and upload it.")
      .addButton((btn) =>
        btn
          .setButtonText("Sync vault to Spectacles")
          .setCta()
          .onClick(() => this.plugin.syncVault())
      );

    new Setting(containerEl)
      .setName("Auto-sync on save")
      .setDesc("Re-sync automatically about 30 seconds after you stop editing.")
      .addToggle((t) =>
        t.setValue(s.autoSyncOnSave).onChange(async (v) => {
          s.autoSyncOnSave = v;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Sync full note body")
      .setDesc("Upload the entire text of every note, not just a 280-character excerpt. Everything is encrypted regardless.")
      .addToggle((t) =>
        t.setValue(s.syncFullBody).onChange(async (v) => {
          s.syncFullBody = v;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl)
      .setName("Excluded folders")
      .setDesc("One folder path per line. Notes in these folders are never synced.")
      .addTextArea((ta) => {
        ta.setPlaceholder("Private\nDaily/Journal");
        ta.setValue(s.excludeFolders.join("\n"));
        ta.onChange(async (v) => {
          s.excludeFolders = splitLines(v);
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName("Excluded tags")
      .setDesc("One tag per line (with or without #). Notes carrying any of these tags are skipped.")
      .addTextArea((ta) => {
        ta.setPlaceholder("#private\nsecret");
        ta.setValue(s.excludeTags.join("\n"));
        ta.onChange(async (v) => {
          s.excludeTags = splitLines(v);
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl).setName("Advanced").setHeading();

    new Setting(containerEl)
      .setName("Backend URL")
      .setDesc("Where the encrypted vault is uploaded. The plugin appends /sync.")
      .addText((txt) =>
        txt
          .setPlaceholder(DEFAULT_SETTINGS.backendUrl)
          .setValue(s.backendUrl)
          .onChange(async (v) => {
            s.backendUrl = v.trim();
            await this.plugin.saveSettings();
          })
      );

    new Setting(containerEl)
      .setName("Last sync")
      .setDesc(s.lastSyncAt ? new Date(s.lastSyncAt).toLocaleString() : "Never");

    new Setting(containerEl).setName("Danger zone").setHeading();

    new Setting(containerEl)
      .setName("Delete remote data")
      .setDesc(
        "Permanently remove this vault's uploaded (encrypted) data from the backend. " +
          "Spectacles won't be able to load it until you sync again."
      )
      .addButton((btn) =>
        btn
          .setButtonText("Delete remote data")
          .setWarning()
          .onClick(() => {
            new ConfirmModal(this.app, {
              title: "Delete remote data?",
              body: "This removes your uploaded vault from the backend and can't be undone.",
              confirmText: "Delete",
              onConfirm: () => this.plugin.deleteRemoteData(),
            }).open();
          })
      );
  }
}

class ConfirmModal extends Modal {
  private opts: { title: string; body: string; confirmText: string; onConfirm: () => void };

  constructor(
    app: App,
    opts: { title: string; body: string; confirmText: string; onConfirm: () => void }
  ) {
    super(app);
    this.opts = opts;
  }

  onOpen(): void {
    this.titleEl.setText(this.opts.title);
    this.contentEl.createEl("p", { text: this.opts.body });
    new Setting(this.contentEl)
      .addButton((b) => b.setButtonText("Cancel").onClick(() => this.close()))
      .addButton((b) =>
        b
          .setButtonText(this.opts.confirmText)
          .setWarning()
          .onClick(() => {
            this.close();
            this.opts.onConfirm();
          })
      );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

function splitLines(value: string): string[] {
  return value
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}
