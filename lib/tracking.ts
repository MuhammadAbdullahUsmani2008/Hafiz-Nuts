/**
 * HAFIZ NUTS - where tracking scripts may load.
 *
 * Only on the real domain (test orders must not reach the ad accounts), and
 * never on the admin or on private order pages, whose addresses are secret.
 * Written as a JavaScript expression for use inside the inline snippets.
 */
export const TRACKING_ALLOWED_JS =
  "/^(www\\.)?hafiznuts\\.com$/.test(location.hostname) && !/^\\/(admin|order)(\\/|$)/.test(location.pathname)";
