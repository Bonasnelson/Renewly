// The part of Google's sign-in script we call.
export {};

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(config: {
            client_id: string;
            nonce: string;
            ux_mode: "popup" | "redirect";
            login_uri: string;
            callback: (response: { credential: string }) => void;
          }): void;
          renderButton(parent: HTMLElement, options: Record<string, string | number | (() => void)>): void;
        };
      };
    };
  }
}
