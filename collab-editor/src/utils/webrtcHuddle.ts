import { WebsocketProvider } from 'y-websocket';

interface SignalMessage {
  to: number;
  type: 'offer' | 'answer' | 'ice';
  payload: unknown;
}

export class AwarenessVoiceHuddle {
  private provider: WebsocketProvider;
  private localStream: MediaStream | null = null;
  private peers = new Map<number, RTCPeerConnection>();
  private audioElements = new Map<number, HTMLAudioElement>();
  private signals: SignalMessage[] = [];
  private isJoined = false;
  private isMuted = false;
  private processedSignals = new Set<string>();

  constructor(provider: WebsocketProvider) {
    this.provider = provider;
    this.provider.awareness.on('change', this.handleAwarenessChange);
  }

  async join(): Promise<void> {
    if (this.isJoined) return;
    this.localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    this.isJoined = true;
    this.isMuted = false;
    this.broadcastState();

    this.provider.awareness.getStates().forEach((state, clientId) => {
      if (clientId !== this.provider.awareness.clientID && state.voice?.joined) {
        this.createPeer(clientId, true);
      }
    });
  }

  leave(): void {
    this.isJoined = false;
    this.localStream?.getTracks().forEach((t) => t.stop());
    this.localStream = null;

    this.peers.forEach((pc) => pc.close());
    this.peers.clear();

    this.audioElements.forEach((el) => el.remove());
    this.audioElements.clear();

    this.signals = [];
    this.processedSignals.clear();
    this.provider.awareness.setLocalStateField('voice', null);
  }

  toggleMute(): boolean {
    if (!this.localStream) return false;
    this.isMuted = !this.isMuted;
    this.localStream.getAudioTracks().forEach((t) => {
      t.enabled = !this.isMuted;
    });
    this.broadcastState();
    return this.isMuted;
  }

  private broadcastState() {
    this.provider.awareness.setLocalStateField('voice', {
      joined: this.isJoined,
      muted: this.isMuted,
      signals: [...this.signals],
    });
  }

  private pushSignal(msg: SignalMessage) {
    this.signals = [...this.signals.slice(-15), msg];
    this.broadcastState();
  }

  private async createPeer(remoteId: number, initiator: boolean): Promise<RTCPeerConnection> {
    const existing = this.peers.get(remoteId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    this.peers.set(remoteId, pc);

    this.localStream?.getTracks().forEach((track) => {
      if (this.localStream) pc.addTrack(track, this.localStream);
    });

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.pushSignal({ to: remoteId, type: 'ice', payload: e.candidate.toJSON() });
      }
    };

    pc.ontrack = (e) => {
      let audio = this.audioElements.get(remoteId);
      if (!audio) {
        audio = document.createElement('audio');
        audio.autoplay = true;
        document.body.appendChild(audio);
        this.audioElements.set(remoteId, audio);
      }
      audio.srcObject = e.streams[0];
    };

    if (initiator) {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.pushSignal({ to: remoteId, type: 'offer', payload: offer });
    }

    return pc;
  }

  private handleAwarenessChange = async () => {
    if (!this.isJoined) return;
    const myId = this.provider.awareness.clientID;

    this.provider.awareness.getStates().forEach(async (state, remoteId) => {
      if (remoteId === myId) return;

      if (!state.voice?.joined && this.peers.has(remoteId)) {
        this.peers.get(remoteId)?.close();
        this.peers.delete(remoteId);
        this.audioElements.get(remoteId)?.remove();
        this.audioElements.delete(remoteId);
        return;
      }

      const incoming: SignalMessage[] = state.voice?.signals || [];
      for (const sig of incoming) {
        if (sig.to !== myId) continue;
        const key = `${remoteId}:${sig.type}:${JSON.stringify(sig.payload)}`;
        if (this.processedSignals.has(key)) continue;
        this.processedSignals.add(key);

        try {
          if (sig.type === 'offer') {
            const pc = await this.createPeer(remoteId, false);
            await pc.setRemoteDescription(new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            this.pushSignal({ to: remoteId, type: 'answer', payload: answer });
          } else if (sig.type === 'answer') {
            const pc = this.peers.get(remoteId);
            if (pc && pc.signalingState !== 'stable') {
              await pc.setRemoteDescription(new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit));
            }
          } else if (sig.type === 'ice') {
            const pc = this.peers.get(remoteId);
            if (pc) {
              await pc.addIceCandidate(new RTCIceCandidate(sig.payload as RTCIceCandidateInit));
            }
          }
        } catch {
          // Ignore stale SDP/ICE races
        }
      }
    });
  };

  destroy() {
    this.leave();
    this.provider.awareness.off('change', this.handleAwarenessChange);
  }
}