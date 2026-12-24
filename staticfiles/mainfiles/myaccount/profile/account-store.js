// ============================================================
// My Account storage, through the site's Firebase setup
// (/staticfiles/db/dbconfig.js puts db, doc, getDoc, updateDoc, storage ... on window).
//
//   Firestore user_profile/{email}            the profile (owner read/write)
//   Firestore lead/{email}                    sign-up record, used for a new profile
//   Firestore user_assessment_results/{email} assessment attempts
//   Firestore assessment                      the list of assessments
//   Storage   user_cv/{email}_{time}_{name}   CV files
//   Storage   user_images/{email}_{time}_{name} profile photos
//
// Storage rules only allow one level under each folder, so the paths are flat.
// Every save is an updateDoc with field paths, so it never removes other fields.
// ============================================================
import { newProfileDoc, safeFileName, withAudit } from "/staticfiles/mainfiles/myaccount/profile/account-model.js";

const STORAGE_SDK = "https://www.gstatic.com/firebasejs/10.1.0/firebase-storage.js";
const FOLDERS = { cv: "user_cv", image: "user_images" };

const withTimeout = (p, ms, label) =>
  Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error(label + " took too long"), { code: "timeout" })), ms))]);

export function firebaseReady(timeoutMs = 8000) {
  return new Promise((resolve) => {
    const start = Date.now();
    (function check() {
      if (window.db && window.doc && window.getDoc && window.updateDoc && window.setDoc && window.auth && window.onAuthStateChanged && window.storage) resolve(true);
      else if (Date.now() - start > timeoutMs) resolve(false);
      else setTimeout(check, 50);
    })();
  });
}

// The signed-in user once Firebase has restored the session, or null.
export function currentUser() {
  return new Promise((resolve) => {
    let off = null;
    let done = false;
    const finish = (u) => {
      if (done) return;
      done = true;
      if (typeof off === "function") off();
      resolve(u || null);
    };
    try {
      off = window.onAuthStateChanged(window.auth, finish);
    } catch (_) {
      finish(null);
    }
  });
}

export function createFirebaseStore() {
  const ref = (col, id) => window.doc(window.db, col, id);

  return {
    // The profile document, created from the lead record the first time.
    async loadProfile(user) {
      const email = user.email;
      const snap = await withTimeout(window.getDoc(ref("user_profile", email)), 15000, "Loading your profile");
      if (snap.exists()) return snap.data() || {};
      let lead = null;
      try {
        const leadSnap = await window.getDoc(ref("lead", email));
        lead = leadSnap.exists() ? leadSnap.data() : null;
      } catch (_) { }
      const fresh = newProfileDoc({ email, lead, displayName: user.displayName || "", phoneNumber: user.phoneNumber || "" });
      await window.setDoc(ref("user_profile", email), fresh);
      if (!lead) {
        try {
          await window.setDoc(ref("lead", email), { full_name: user.displayName || "", email, phonenumber: user.phoneNumber || "" });
        } catch (_) { }
      }
      return fresh;
    },

    // Saves a patch; returns the patch that was written (with audit fields).
    async save(email, patch, doc) {
      const full = withAudit(patch, doc, email);
      await withTimeout(window.updateDoc(ref("user_profile", email), full), 15000, "Saving");
      return full;
    },

    // Uploads a CV or photo and returns its download link.
    async upload(kind, email, file, onProgress) {
      const folder = FOLDERS[kind];
      if (!folder) throw new Error("Unknown upload");
      const { ref: storageRef, uploadBytesResumable, getDownloadURL } = await import(STORAGE_SDK);
      const path = `${folder}/${email}_${Date.now()}_${safeFileName(file.name)}`;
      const target = storageRef(window.storage, path);
      const task = uploadBytesResumable(target, file, file.type ? { contentType: file.type } : undefined);
      await new Promise((resolve, reject) => {
        task.on(
          "state_changed",
          (s) => onProgress && s.totalBytes && onProgress(s.bytesTransferred / s.totalBytes),
          reject,
          resolve,
        );
      });
      return { url: await getDownloadURL(task.snapshot.ref), path };
    },

    // Assessment attempts and the number of assessments on the site.
    async loadAssessments(email) {
      const [mine, all] = await Promise.allSettled([
        window.getDoc(ref("user_assessment_results", email)),
        window.getDocs(window.collection(window.db, "assessment")),
      ]);
      const results = mine.status === "fulfilled" && mine.value.exists() ? mine.value.data().results || [] : [];
      const total = all.status === "fulfilled" ? all.value.size : 0;
      return { results, total };
    },
  };
}
