/** Decides whether a push request comes from our own Pub/Sub subscription. */
export interface PushAuthenticator {
  authenticate(authorization: string | undefined): Promise<boolean>;
}
