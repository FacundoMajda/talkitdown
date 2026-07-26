import type { TalkitdownBridge } from "../../preload/preload";

declare global {
  interface Window {
    talkitdown: TalkitdownBridge;
  }
}

export {};
