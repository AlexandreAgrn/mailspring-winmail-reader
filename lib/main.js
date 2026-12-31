"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.activate = activate;
exports.deactivate = deactivate;
const mailspring_exports_1 = require("mailspring-exports");
const winmail_content_1 = __importDefault(require("./components/winmail-content"));
const extraction_1 = require("./extraction");
/** Hides winmail.dat from the attachments: WinmailContent shows what is inside instead. */
class WinmailAttachmentFilter extends mailspring_exports_1.MessageViewExtension {
    static filterMessageFiles({ message, files }) {
        if (message.draft)
            return files;
        return files.filter((f) => !(0, extraction_1.isWinmail)(f));
    }
}
let cleanUpTimer = null;
function activate() {
    mailspring_exports_1.ExtensionRegistry.MessageView.register(WinmailAttachmentFilter);
    mailspring_exports_1.ComponentRegistry.register(winmail_content_1.default, { role: 'MessageFooterStatus' });
    // Once per launch, away from the busy start of the app.
    if (AppEnv.isMainWindow())
        cleanUpTimer = setTimeout(() => (0, extraction_1.cleanUp)(), 60000);
}
function deactivate() {
    mailspring_exports_1.ExtensionRegistry.MessageView.unregister(WinmailAttachmentFilter);
    mailspring_exports_1.ComponentRegistry.unregister(winmail_content_1.default);
    clearTimeout(cleanUpTimer);
    (0, extraction_1.clearExtractions)();
}
