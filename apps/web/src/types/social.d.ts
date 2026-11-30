// Minimal typings for the two provider SDKs, which are loaded from their own CDNs at runtime.

interface GoogleCredentialResponse { credential: string }

interface GoogleIdApi {
  initialize(config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    nonce?: string;
    ux_mode?: 'popup' | 'redirect';
    auto_select?: boolean;
  }): void;
  renderButton(
    parent: HTMLElement,
    options: { theme?: 'outline' | 'filled_blue' | 'filled_black'; size?: 'large' | 'medium' | 'small'; shape?: 'rectangular' | 'pill'; text?: 'signin_with' | 'signup_with' | 'continue_with'; width?: number },
  ): void;
}

interface AppleSignInResponse {
  authorization: { id_token: string; code: string };
  /** Only present the first time a user authorises the app. */
  user?: { name?: { firstName?: string; lastName?: string }; email?: string };
}

interface AppleIdAuth {
  init(config: { clientId: string; scope: string; redirectURI: string; nonce?: string; state?: string; usePopup: boolean }): void;
  signIn(): Promise<AppleSignInResponse>;
}

interface Window {
  google?: { accounts: { id: GoogleIdApi } };
  AppleID?: { auth: AppleIdAuth };
}
