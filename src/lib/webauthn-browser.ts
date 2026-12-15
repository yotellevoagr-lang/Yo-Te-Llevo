"use client";

export function bufferToBase64Url(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlToBuffer(base64url: string): ArrayBuffer {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const pad = base64.length % 4 === 0 ? "" : "=".repeat(4 - (base64.length % 4));
  const binary = atob(base64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function isWebAuthnBrowserSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.credentials) &&
    typeof navigator.credentials.create === "function" &&
    typeof navigator.credentials.get === "function"
  );
}

export async function createBrowserPasskey(serverOptions: any): Promise<{
  id: string;
  clientDataJSON: string;
  authenticatorData: string;
  publicKeySpki: string;
  algorithm: number;
  transports?: string[];
}> {
  if (!isWebAuthnBrowserSupported()) {
    throw new Error("Tu navegador no soporta Passkeys / WebAuthn.");
  }

  const publicKey: PublicKeyCredentialCreationOptions = {
    challenge: base64UrlToBuffer(serverOptions.challenge),
    rp: serverOptions.rp,
    user: {
      id: base64UrlToBuffer(serverOptions.user.id),
      name: serverOptions.user.name,
      displayName: serverOptions.user.displayName,
    },
    pubKeyCredParams: serverOptions.pubKeyCredParams,
    timeout: serverOptions.timeout || 60000,
    attestation: "none",
    authenticatorSelection: serverOptions.authenticatorSelection,
    excludeCredentials: (serverOptions.excludeCredentials || []).map((c: any) => ({
      id: base64UrlToBuffer(c.id),
      type: "public-key",
    })),
  };

  const cred = (await navigator.credentials.create({
    publicKey,
  })) as PublicKeyCredential | null;

  if (!cred) {
    throw new Error("No se creó ninguna credencial en el dispositivo.");
  }

  const response = cred.response as AuthenticatorAttestationResponse;
  if (
    typeof response.getPublicKey !== "function" ||
    typeof response.getAuthenticatorData !== "function"
  ) {
    throw new Error(
      "Tu navegador es antiguo y no expone la clave pública WebAuthn. Probá desde Chrome, Edge, Safari o Firefox actualizado."
    );
  }

  const spki = response.getPublicKey();
  const authData = response.getAuthenticatorData();
  if (!spki || !authData) {
    throw new Error("No se pudo leer la clave pública del dispositivo.");
  }

  const algorithm =
    typeof response.getPublicKeyAlgorithm === "function"
      ? response.getPublicKeyAlgorithm()
      : -7;
  const transports =
    typeof response.getTransports === "function" ? response.getTransports() : undefined;

  return {
    id: bufferToBase64Url(cred.rawId),
    clientDataJSON: bufferToBase64Url(response.clientDataJSON),
    authenticatorData: bufferToBase64Url(authData),
    publicKeySpki: bufferToBase64Url(spki),
    algorithm,
    transports,
  };
}

export async function authenticateBrowserPasskey(serverOptions: any): Promise<{
  id: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
}> {
  if (!isWebAuthnBrowserSupported()) {
    throw new Error("Tu navegador no soporta Passkeys / WebAuthn.");
  }

  const publicKey: PublicKeyCredentialRequestOptions = {
    challenge: base64UrlToBuffer(serverOptions.challenge),
    rpId: serverOptions.rpId,
    timeout: serverOptions.timeout || 60000,
    userVerification: serverOptions.userVerification || "preferred",
    allowCredentials: (serverOptions.allowCredentials || []).map((c: any) => ({
      id: base64UrlToBuffer(c.id),
      type: "public-key",
      ...(c.transports ? { transports: c.transports } : {}),
    })),
  };

  const assertion = (await navigator.credentials.get({
    publicKey,
  })) as PublicKeyCredential | null;

  if (!assertion) {
    throw new Error("Verificación biométrica cancelada.");
  }

  const response = assertion.response as AuthenticatorAssertionResponse;
  return {
    id: bufferToBase64Url(assertion.rawId),
    clientDataJSON: bufferToBase64Url(response.clientDataJSON),
    authenticatorData: bufferToBase64Url(response.authenticatorData),
    signature: bufferToBase64Url(response.signature),
  };
}
