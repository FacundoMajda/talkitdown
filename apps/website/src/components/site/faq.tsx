import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

const FAQS: { q: string; a: string }[] = [
  {
    q: "Is talkitdown an offline speech to text app?",
    a: "Yes. Both dictation and transcription run entirely on your machine. The speech model is stored on your disk and runs on your CPU — after installing, talkitdown works with no internet connection at all.",
  },
  {
    q: "Can I use it for offline dictation in any app?",
    a: "Yes. Dictation writes wherever your cursor is: your code editor, email client, chat app, browser, office suite — any text field on Windows, macOS, or Linux.",
  },
  {
    q: "Does it transcribe meetings without joining as a bot?",
    a: "Yes. talkitdown never joins your calls. It captures the audio your computer already plays and turns it into text locally. No participant appears, no host permissions are needed, and nothing is sent anywhere.",
  },
  {
    q: "Is my audio uploaded anywhere?",
    a: "No. There is no upload path in the product. Audio is processed on your CPU and stays on your disk. The AI summary features (paid plans) send only the transcript text to the LLM provider you configure with your own API key — never your audio.",
  },
  {
    q: "Does it work without a GPU?",
    a: "Yes. talkitdown is CPU-only by design: a modern machine with 4 GB of RAM is enough. No graphics card, no cloud accelerator, no special hardware.",
  },
  {
    q: "Can I transcribe YouTube videos and podcasts?",
    a: "Yes. Play anything on your machine — a tutorial, a lecture, a podcast — and talkitdown transcribes what your speakers play. The transcript is saved locally as markdown.",
  },
  {
    q: "What platforms does it support?",
    a: "Windows, macOS, and Linux. One native desktop app, install and go.",
  },
  {
    q: "How is this different from cloud transcription services?",
    a: "Cloud services process your audio on their servers, usually require an account and a subscription, and often join your calls as a bot. talkitdown runs on your CPU, needs no account, keeps every byte on your disk, and never joins a call.",
  },
  {
    q: "Can I keep transcripts on my machine?",
    a: "That is the only place they live. Every session is saved locally — searchable in the app, readable as markdown in any editor, and exportable when you want to move it yourself.",
  },
  {
    q: "Is it really free?",
    a: "Yes. The Free plan includes full dictation and transcription with 7-day transcript history, 100% offline. Paid plans add unlimited history and AI summaries — and the Early Adopter plan locks the lowest price forever.",
  },
];

export function Faq() {
  return (
    <section id="faq" className="scroll-mt-20 border-b border-border py-24">
      <div className="mx-auto max-w-7xl px-6 md:px-[6vw]">
        <div className="mb-10 flex items-baseline justify-between gap-6 border-b border-dashed border-border pb-4">
          <p className="t-label text-muted-foreground">[ FAQ ]</p>
          <p className="t-meta hidden text-muted-foreground sm:block">
            offline speech to text
          </p>
        </div>

        <div className="mx-auto max-w-3xl">
          <h2 className="t-display mb-12 text-balance text-[clamp(1.75rem,4vw,3rem)] text-foreground">
            Everything about private, local dictation and transcription.
          </h2>

          <Accordion type="single" collapsible>
            {FAQS.map((item, i) => (
              <AccordionItem key={item.q} value={`item-${i}`}>
                <AccordionTrigger className="text-left">
                  <span className="t-title mr-3 text-xs text-primary">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="t-body font-medium text-foreground">
                    {item.q}
                  </span>
                </AccordionTrigger>
                <AccordionContent className="t-body text-muted-foreground">
                  {item.a}
                </AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </div>
    </section>
  );
}
