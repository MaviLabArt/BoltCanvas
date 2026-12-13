import { finalizeEvent, generateSecretKey, nip19 } from "nostr-tools";
import { studioTestimonials } from "./studioTestimonials.js";

const event = finalizeEvent({kind:1,content:"Demo",created_at:1700000000,tags:[]},generateSecretKey());
const ref = nip19.neventEncode({id:event.id});

describe("Studio testimonials",()=>{
  it("accepts references, deduplicates and flags bad lines",()=>{
    const result = studioTestimonials([ref,"nostr:"+ref,"https://njump.me/"+ref,"nevent1bad",""].join("\n"));
    expect(result.invalid).toEqual([4]);
    expect(result.testimonials.map(t=>t.studio)).toEqual(["reference"]);
  });
  it("uses only the verified note matching the reference",()=>{
    const result = studioTestimonials([ref,JSON.stringify(event),ref].join("\n"));
    expect(result.testimonials).toMatchObject([{studio:"signed",content:"Demo",id:event.id}]);
  });
  it("rejects tampered text and non-public notes",()=>{
    const dm = finalizeEvent({kind:4,content:"Demo",created_at:1700000000,tags:[]},generateSecretKey());
    expect(studioTestimonials([JSON.stringify({...event,content:"edited"}),JSON.stringify(dm)].join("\n")))
      .toEqual({invalid:[1,2],testimonials:[]});
  });
});
