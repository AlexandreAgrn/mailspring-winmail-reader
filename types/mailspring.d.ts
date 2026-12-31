// Loose typings for the modules Mailspring provides to plugins at runtime.
declare module 'mailspring-exports' {
  export const React: typeof import('react');
  export const Actions: any;
  export const AccountStore: any;
  export const AttachmentStore: any;
  export const ComponentRegistry: any;
  export const ComposerExtension: any;
  export const Contact: any;
  export const DatabaseStore: any;
  export const ExtensionRegistry: any;
  export const File: any;
  export const Message: any;
  export const MessageBodyProcessor: any;
  export const MessageViewExtension: any;
  export const PreferencesUIStore: any;
  export const QuotedHTMLTransformer: any;
  export const RegExpUtils: any;
  export const Utils: any;
  export function getCurrentLocale(): string;
}

declare const AppEnv: any;

declare module 'mailspring-component-kit';
