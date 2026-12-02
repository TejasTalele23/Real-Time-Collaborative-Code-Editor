import { useEffect, useRef, useImperativeHandle, forwardRef } from 'react';
import { EditorState, Compartment } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { LanguageDescription } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { oneDark } from '@codemirror/theme-one-dark';
import { yCollab } from 'y-codemirror.next';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';

export interface CodeEditorHandle {
  scrollToCursor: (clientId: number) => void;
}

interface CodeEditorProps {
  yText: Y.Text;
  doc: Y.Doc;
  provider: WebsocketProvider;
  activeFile: string;
  userName: string;
  userColor: string;
  readOnly: boolean;
  onLanguageDetected?: (langName: string) => void;
}

export const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(
  (
    { yText, doc, provider, activeFile, userName, userColor, readOnly, onLanguageDetected },
    ref
  ) => {
    const editorRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const languageCompartment = useRef(new Compartment());
    const readOnlyCompartment = useRef(new Compartment());

    useImperativeHandle(ref, () => ({
      scrollToCursor: (clientId: number) => {
        const view = viewRef.current;
        if (!view) return;
        const state = provider.awareness.getStates().get(clientId);
        if (!state?.cursor?.head) return;

        const absPos = Y.createAbsolutePositionFromRelativePosition(state.cursor.head, doc);
        if (absPos && absPos.type === yText) {
          const clamped = Math.min(absPos.index, view.state.doc.length);
          view.dispatch({
            effects: EditorView.scrollIntoView(clamped, { y: 'center' }),
          });
        }
      },
    }));

    useEffect(() => {
      provider.awareness.setLocalStateField('user', {
        name: userName,
        color: userColor,
        colorLight: userColor + '33',
        activeFile,
      });
    }, [provider, userName, userColor, activeFile]);

    useEffect(() => {
      let cancelled = false;
      const desc = LanguageDescription.matchFilename(languages, activeFile);
      onLanguageDetected?.(desc ? desc.name : 'Plain Text');

      if (!desc) {
        viewRef.current?.dispatch({
          effects: languageCompartment.current.reconfigure([]),
        });
        return;
      }

      desc.load().then((support) => {
        if (!cancelled && viewRef.current) {
          viewRef.current.dispatch({
            effects: languageCompartment.current.reconfigure(support),
          });
        }
      });

      return () => {
        cancelled = true;
      };
    }, [activeFile, onLanguageDetected]);

    useEffect(() => {
      if (!viewRef.current) return;
      viewRef.current.dispatch({
        effects: readOnlyCompartment.current.reconfigure(EditorState.readOnly.of(readOnly)),
      });
    }, [readOnly]);

    useEffect(() => {
      if (!editorRef.current) return;
      editorRef.current.innerHTML = '';

      const undoManager = new Y.UndoManager(yText);

      const state = EditorState.create({
        doc: yText.toString(),
        extensions: [
          basicSetup,
          oneDark,
          languageCompartment.current.of([]),
          readOnlyCompartment.current.of(EditorState.readOnly.of(readOnly)),
          yCollab(yText, provider.awareness, { undoManager }),
        ],
      });

      const view = new EditorView({
        state,
        parent: editorRef.current,
      });

      viewRef.current = view;

      const desc = LanguageDescription.matchFilename(languages, activeFile);
      if (desc) {
        desc.load().then((support) => {
          view.dispatch({
            effects: languageCompartment.current.reconfigure(support),
          });
        });
      }

      return () => {
        undoManager.destroy();
        view.destroy();
        viewRef.current = null;
      };
    }, [yText, provider]);

    return (
      <div
        ref={editorRef}
        style={{
          height: '100%',
          width: '100%',
          overflow: 'hidden',
        }}
      />
    );
  }
);