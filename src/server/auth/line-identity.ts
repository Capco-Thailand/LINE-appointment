export interface LineIdentity {
  subject: string;
  displayName: string;
  pictureUrl?: string;
}

export interface LineIdentityVerifier {
  /** Returns null when the token does not establish a valid LINE identity. */
  verifyIdToken(idToken: string): Promise<LineIdentity | null>;
}
