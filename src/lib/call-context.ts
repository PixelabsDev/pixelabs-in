import { createContext, useContext } from "react";

export interface CallPeer {
  id: string;
  name: string;
  avatar: string | null;
}

export type CallStatus = "idle" | "outgoing" | "incoming" | "connecting" | "active" | "ended";

export interface CallContextValue {
  status: CallStatus;
  startCall: (peer: CallPeer, video: boolean) => void;
}

export const CallContext = createContext<CallContextValue>({
  status: "idle",
  startCall: () => {},
});

export function useCall() {
  return useContext(CallContext);
}
