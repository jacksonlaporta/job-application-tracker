"use server";

import { redirect } from "next/navigation";
import { getAppUrl, getCognitoClientId, getCognitoDomain } from "./oidc";
import { deleteSession } from "./session";

export async function signOut() {
  await deleteSession();

  const logoutUrl = new URL("/logout", getCognitoDomain());
  logoutUrl.searchParams.set("client_id", getCognitoClientId());
  logoutUrl.searchParams.set("logout_uri", `${getAppUrl()}/`);

  redirect(logoutUrl.toString());
}
