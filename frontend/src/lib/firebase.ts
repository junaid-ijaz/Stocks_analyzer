// Only the sign-in parts of Firebase (the full package adds a database client we do not need).
// Loaded only when someone signs in, to keep pages light.
import { initializeApp } from "@firebase/app";
import { browserPopupRedirectResolver, GoogleAuthProvider, initializeAuth, inMemoryPersistence, signInWithPopup, signOut } from "@firebase/auth";

// Not secret: these only say which Firebase project to use. Who may sign in is controlled in the Firebase console.
const app = initializeApp({
  apiKey: "AIzaSyDOaPyzZocWGYt668Ljk3jIDAtmFnfk65A",
  authDomain: "stocksinfo-3dee6.firebaseapp.com",
  projectId: "stocksinfo-3dee6",
  appId: "1:924122099224:web:a7a6b2a5f952810d01dd6d",
});
// Our own cookie keeps people signed in, so Firebase needn't remember anything.
const auth = initializeAuth(app, { persistence: inMemoryPersistence, popupRedirectResolver: browserPopupRedirectResolver });

/** Google's sign-in window. Resolves to a token our API can check. */
export async function googleToken(): Promise<string> {
  const google = new GoogleAuthProvider();
  google.setCustomParameters({ prompt: "select_account" });
  const { user } = await signInWithPopup(auth, google);
  const token = await user.getIdToken();
  await signOut(auth);
  return token;
}
