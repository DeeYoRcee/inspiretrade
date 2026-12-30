import { get, ref } from "firebase/database";
import { db } from "@/lib/firebase";

/** Small chat avatars must not download the author's whole media gallery. */
export async function readAuthorMedia(uid: string) {
  const [avatar, avatarVideo, username] = await Promise.all(
    ["avatar", "avatarVideo", "username"].map(async (field) => {
      const value = (await get(ref(db, `users/${uid}/profile/${field}`))).val();
      return typeof value === "string" ? value : null;
    }),
  );
  return { avatar, avatarVideo, username };
}

/** Handle resolution needs no image/video bytes from the profile node. */
export async function readProfileHandles(uid: string) {
  const [username, usernames] = await Promise.all([
    get(ref(db, `users/${uid}/profile/username`)),
    get(ref(db, `users/${uid}/profile/usernames`)),
  ]);
  return { username: username.val(), usernames: usernames.val() };
}
