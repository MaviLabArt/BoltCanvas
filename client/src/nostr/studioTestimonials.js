import { nip19, verifyEvent } from "nostr-tools";

// Studio never looks up an event or loads remote media.
export function studioTestimonials(input) {
  const events = new Map();
  const invalid = [];
  String(input || "").split(/\r?\n/).forEach((raw,index) => {
    const line = raw.trim();
    if (!line) return;
    try {
      if (line.startsWith("{")) {
        const event = JSON.parse(line);
        if (event.kind !== 1 || !Number.isSafeInteger(event.created_at) ||
            event.created_at < 0 || event.created_at > 8640000000000 || !verifyEvent(event)) throw Error();
        events.set(event.id, {
          id:event.id, studio:"signed", content:event.content, createdAt:event.created_at,
          author:{name:nip19.npubEncode(event.pubkey).slice(0,14)+"…"}
        });
        return;
      }
      const code = line.replace(/^(nostr:|https:\/\/njump\.me\/)/i,"");
      const {type,data} = nip19.decode(code);
      if (type !== "nevent" || !/^[a-f0-9]{64}$/.test(data.id)) throw Error();
      if (!events.has(data.id)) events.set(data.id,{id:data.id,studio:"reference",
        identifier:code,author:{name:code.slice(0,12)+"…"+code.slice(-6)}});
    } catch {
      invalid.push(index+1);
    }
  });
  return { testimonials:[...events.values()], invalid };
}
