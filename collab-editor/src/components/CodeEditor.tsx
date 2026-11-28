// src/components/CodeEditor.tsx
import { useEffect, useRef } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { yCollab } from 'y-codemirror.next';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';

interface CodeEditorProps {
  yText: Y.Text;
  provider: WebsocketProvider;
  userName: string;
  userColor: string;
}

export const CodeEditor = ({ yText, provider, userName, userColor }: CodeEditorProps) => {
  const editorRef = useRef<HTMLDivElement>(null);

  // Sync user profile to Yjs awareness whenever name or color changes
  useEffect(() => {
    provider.awareness.setLocalStateField('user', {
      name: userName,
      color: userColor,
      colorLight: userColor + '33',
    });
  }, [provider, userName, userColor]);

  // Mount CodeMirror once per yText/provider instance
  useEffect(() => {
    if (!editorRef.current) return;
    editorRef.current.innerHTML = '';

    const undoManager = new Y.UndoManager(yText);

    const state = EditorState.create({
      doc: yText.toString(),
      extensions: [
        basicSetup,
        javascript(),
        yCollab(yText, provider.awareness, { undoManager }),
      ],
    });

    const view = new EditorView({
      state,
      parent: editorRef.current,
    });

    return () => {
      undoManager.destroy();
      view.destroy();
    };
  }, [yText, provider]);

  return (
    <div
      ref={editorRef}
      style={{
        border: '1px solid #ccc',
        borderRadius: '6px',
        minHeight: '450px',
        width: '100%',
        overflow: 'hidden',
      }}
    />
  );
};