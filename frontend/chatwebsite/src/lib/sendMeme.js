import { emitWithAck } from "../socket";

// Delivers the meme into the chat in real time (and waits until the server stored it),
// then records the share for profile "Sent" grids and stats.
export async function sendMeme(api, receiverId, meme) {
  await emitWithAck("send_meme", { receiverId, meme: { _id: meme._id } });
  await api.post("/send", { memeid: meme._id, receiverId });
}
