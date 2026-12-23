// ============================================================
// /myaccount/ entry: waits for Firebase, checks the login and mounts the page.
// Not logged in -> /login/?redirect_url=/myaccount/ (login sends the user back).
// ============================================================
import { mount } from "/staticfiles/mainfiles/myaccount/profile/account-app.js";
import { createFirebaseStore, currentUser, firebaseReady } from "/staticfiles/mainfiles/myaccount/profile/account-store.js";
import { readCvText } from "/staticfiles/mainfiles/myaccount/profile/account-cv-text.js";

const root = document.getElementById("ma-root");

function fatal(title, text) {
  root.removeAttribute("aria-busy");
  root.innerHTML = `<div class="ma-fatal" role="alert"><h1>${title}</h1><p>${text}</p><button type="button" class="ma-btn ma-btn-primary" id="ma-reload">Try again</button></div>`;
  document.getElementById("ma-reload").addEventListener("click", () => location.reload());
}

(async () => {
  if (!(await firebaseReady())) {
    fatal("My Account didn't load", "Please check your connection and refresh the page.");
    return;
  }
  const user = await currentUser();
  if (!user || !user.email) {
    location.replace("/login/?redirect_url=" + encodeURIComponent(location.pathname + location.hash));
    return;
  }
  try {
    localStorage.setItem("email", user.email); // older pages read it
  } catch (_) {}
  await mount({ root, store: createFirebaseStore(), user, readCv: readCvText });
})();
