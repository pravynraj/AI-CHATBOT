import { isValidElement, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';

function getTextContent(node) {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(getTextContent).join('');
  if (isValidElement(node)) return getTextContent(node.props.children);
  return '';
}

function CodeBlock({ children, node, ...props }) {
  const [copyState, setCopyState] = useState('Copy');
  const codeElement = isValidElement(children) ? children : null;
  const className = codeElement?.props.className || '';
  const language = className.match(/language-([\w-]+)/)?.[1] || 'code';
  const code = getTextContent(children).replace(/\n$/, '');

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyState('Copied');
    } catch {
      setCopyState('Copy failed');
    }
    window.setTimeout(() => setCopyState('Copy'), 1500);
  }

  return (
    <div className="code-block">
      <div className="code-block-toolbar">
        <span>{language}</span>
        <button type="button" onClick={copyCode} aria-label={`Copy ${language} code`}>
          {copyState}
        </button>
      </div>
      <pre {...props}>{children}</pre>
    </div>
  );
}

export default function MarkdownMessage({ content }) {
  return (
    <div className="markdown-body">
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={{ pre: CodeBlock }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
