"use client"

import { useDeferredValue, useEffect, useRef, useState } from "react"

const PYODIDE_VERSION = "0.29.3"
const PYODIDE_SCRIPT_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/pyodide.js`
const PYODIDE_INDEX_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`

const starterCode = `from math import sin, pi

title = "Velocity Wave"
samples = [round(sin(step / 6 * pi), 3) for step in range(13)]

print(title)
print("-" * len(title))

for index, value in enumerate(samples):
    width = int((value + 1) * 8)
    bar = "#" * width
    print(f"{index:02d} | {value:>6} | {bar}")

peak = max(samples)
f"Peak amplitude: {peak}"`

const completions = [
  {
    trigger: "print",
    label: "print()",
    detail: "Wrap a value in print() for quick debugging.",
    template: "print([[cursor]])",
  },
  {
    trigger: "range",
    label: "range()",
    detail: "Generate a sequence of integers for loops.",
    template: "range([[cursor]])",
  },
  {
    trigger: "enumerate",
    label: "enumerate()",
    detail: "Loop through items with both index and value.",
    template: "enumerate([[cursor]])",
  },
  {
    trigger: "len",
    label: "len()",
    detail: "Measure the size of a list, string, or dict.",
    template: "len([[cursor]])",
  },
  {
    trigger: "sum",
    label: "sum()",
    detail: "Total the numeric values in an iterable.",
    template: "sum([[cursor]])",
  },
  {
    trigger: "for",
    label: "for ... in ...",
    detail: "Create a loop with an indented body.",
    template: (indentation) => `for item in items:\n${indentation}    [[cursor]]`,
  },
  {
    trigger: "if",
    label: "if condition:",
    detail: "Create a conditional block with an indented body.",
    template: (indentation) => `if condition:\n${indentation}    [[cursor]]`,
  },
  {
    trigger: "def",
    label: "def function_name()",
    detail: "Start a function definition and continue in the body.",
    template: (indentation) => `def function_name():\n${indentation}    [[cursor]]`,
  },
  {
    trigger: "from",
    label: "from module import",
    detail: "Import specific names from a module.",
    template: "from module import [[cursor]]",
  },
  {
    trigger: "import",
    label: "import module",
    detail: "Import a module before you use it.",
    template: "import [[cursor]]",
  },
]

const starterAgentMessages = [
  {
    role: "assistant",
    content:
      "Ask me any Python question. I can help with syntax, errors, functions, loops, standard library usage, and the code in your editor.",
  },
]

const agentQuickPrompts = [
  "Explain what this code does.",
  "Help me debug my current Python code.",
  "How do Python lists and tuples differ?",
]

const pythonKeywords = new Set([
  "and",
  "as",
  "assert",
  "async",
  "await",
  "break",
  "class",
  "continue",
  "def",
  "del",
  "elif",
  "else",
  "except",
  "False",
  "finally",
  "for",
  "from",
  "global",
  "if",
  "import",
  "in",
  "is",
  "lambda",
  "None",
  "nonlocal",
  "not",
  "or",
  "pass",
  "raise",
  "return",
  "True",
  "try",
  "while",
  "with",
  "yield",
])

const pythonBuiltins = new Set([
  "abs",
  "all",
  "any",
  "bool",
  "dict",
  "enumerate",
  "filter",
  "float",
  "int",
  "len",
  "list",
  "map",
  "max",
  "min",
  "pow",
  "print",
  "range",
  "repr",
  "reversed",
  "round",
  "set",
  "sorted",
  "str",
  "sum",
  "tuple",
  "type",
  "zip",
])

const pythonExecutorSetup = `
import ast
import contextlib
import io
import json
import traceback

def __luma_execute(source):
    namespace = {"__name__": "__main__", "__builtins__": __builtins__}
    stdout = io.StringIO()
    stderr = io.StringIO()
    result = None
    error = ""
    ok = True

    with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
        try:
            tree = ast.parse(source, mode="exec")
            body = tree.body
            if body and isinstance(body[-1], ast.Expr):
                prefix = ast.Module(body=body[:-1], type_ignores=[])
                last_expr = ast.Expression(body[-1].value)
                exec(compile(prefix, "<luma-studio>", "exec"), namespace, namespace)
                result = eval(compile(last_expr, "<luma-studio>", "eval"), namespace, namespace)
            else:
                exec(compile(tree, "<luma-studio>", "exec"), namespace, namespace)
        except Exception:
            ok = False
            error = traceback.format_exc()

    payload = {
        "ok": ok,
        "stdout": stdout.getvalue(),
        "stderr": stderr.getvalue(),
        "result": "" if result is None else repr(result),
        "error": error,
    }
    return json.dumps(payload)
`

function buildOutput(payload) {
  const blocks = []

  if (payload.stdout?.trim()) {
    blocks.push(payload.stdout.trimEnd())
  }

  if (payload.stderr?.trim()) {
    blocks.push(payload.stderr.trimEnd())
  }

  if (payload.result?.trim()) {
    blocks.push(`>>> ${payload.result}`)
  }

  if (!payload.ok && payload.error?.trim()) {
    blocks.push(payload.error.trimEnd())
  }

  return blocks.join("\n\n")
}

function escapeHtml(value) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
}

function highlightPython(source) {
  const tokenPattern =
    /((?:\b(?:r|u|b|f|rb|br|rf|fr)?)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'))|(@[A-Za-z_]\w*)|(#.*$)|(\b\d+(?:\.\d+)?\b)|(\b[A-Za-z_]\w*\b)/gm

  let result = ""
  let lastIndex = 0

  for (const match of source.matchAll(tokenPattern)) {
    const token = match[0]
    const start = match.index ?? 0

    result += escapeHtml(source.slice(lastIndex, start))

    let className = ""

    if (match[1]) {
      className = "token token--string"
    } else if (match[2]) {
      className = "token token--decorator"
    } else if (match[3]) {
      className = "token token--comment"
    } else if (match[4]) {
      className = "token token--number"
    } else if (match[5]) {
      if (pythonKeywords.has(token)) {
        className = "token token--keyword"
      } else if (pythonBuiltins.has(token)) {
        className = "token token--builtin"
      }
    }

    result += className
      ? `<span class="${className}">${escapeHtml(token)}</span>`
      : escapeHtml(token)

    lastIndex = start + token.length
  }

  result += escapeHtml(source.slice(lastIndex))

  if (source.endsWith("\n")) {
    result += "\n"
  }

  return result
}

function materializeCompletion(template) {
  const cursorToken = "[[cursor]]"
  const cursorOffset = template.indexOf(cursorToken)

  return {
    text: template.replace(cursorToken, ""),
    cursorOffset: cursorOffset === -1 ? template.length : cursorOffset,
  }
}

function getActiveCompletion(source, caretPosition) {
  const beforeCursor = source.slice(0, caretPosition)
  const fragmentMatch = beforeCursor.match(/([A-Za-z_][A-Za-z0-9_]*)$/)
  const fragment = fragmentMatch?.[1] ?? ""

  if (fragment.length < 2) {
    return null
  }

  const lineStart = beforeCursor.lastIndexOf("\n") + 1
  const lineText = beforeCursor.slice(lineStart)
  const indentation = lineText.match(/^\s*/)?.[0] ?? ""

  const suggestion = completions.find((item) => item.trigger.startsWith(fragment))

  if (!suggestion) {
    return null
  }

  const template =
    typeof suggestion.template === "function"
      ? suggestion.template(indentation)
      : suggestion.template
  const snippet = materializeCompletion(template)

  return {
    ...suggestion,
    fragment,
    start: caretPosition - fragment.length,
    end: caretPosition,
    text: snippet.text,
    cursorOffset: snippet.cursorOffset,
  }
}

function getCoderHint({ code, activeCompletion, hasError, hasResult, isEngineReady, isRunning }) {
  if (!isEngineReady) {
    return {
      title: "Preparing Python runtime",
      message: "Pyodide is loading. Your code will run as soon as the runtime is ready.",
      action: "You can still type while the engine boots.",
    }
  }

  if (isRunning) {
    return {
      title: "Executing code",
      message: "The result canvas is refreshing now.",
      action: "Press Ctrl/Cmd + Enter any time you want an immediate run.",
    }
  }

  if (hasError) {
    return {
      title: "Follow the first traceback line",
      message: "Fix the first failing line in the result canvas before chasing later errors.",
      action: activeCompletion
        ? `Press Tab to autocomplete ${activeCompletion.label}.`
        : "Use print() to inspect values just before the failing line.",
    }
  }

  if (activeCompletion) {
    return {
      title: `Tab can autocomplete ${activeCompletion.label}`,
      message: activeCompletion.detail,
      action: "Press Tab to accept this suggestion.",
    }
  }

  if (!code.includes("print(")) {
    return {
      title: "Need quick debugging output?",
      message: "Use print() when you want to inspect variables or intermediate values.",
      action: "Type `pri` or `print` and press Tab to autocomplete print().",
    }
  }

  if (!hasResult) {
    return {
      title: "Show a final value in the result panel",
      message: "The result canvas displays printed lines and also the final expression value.",
      action: "Leave a variable or expression on the last line to get a `>>>` preview.",
    }
  }

  return {
    title: "Live coding tip",
    message: "Printed lines explain the steps, and the final expression shows the end result.",
    action: "Use Tab for autocomplete whenever a Python keyword or function matches your current word.",
  }
}

function ensurePyodideScript() {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined") {
      reject(new Error("Pyodide can only load in the browser."))
      return
    }

    if (window.loadPyodide) {
      resolve()
      return
    }

    const existingScript = document.querySelector('script[data-pyodide-script="true"]')

    if (existingScript) {
      existingScript.addEventListener("load", () => resolve(), { once: true })
      existingScript.addEventListener(
        "error",
        () => reject(new Error("Failed to load the Pyodide script.")),
        { once: true },
      )
      return
    }

    const script = document.createElement("script")
    script.src = PYODIDE_SCRIPT_URL
    script.async = true
    script.dataset.pyodideScript = "true"
    script.onload = () => resolve()
    script.onerror = () => reject(new Error("Failed to load the Pyodide script."))
    document.body.appendChild(script)
  })
}

export default function PythonStudio() {
  const [code, setCode] = useState(starterCode)
  const deferredCode = useDeferredValue(code)
  const [output, setOutput] = useState("")
  const [resultState, setResultState] = useState("Ready")
  const [runtimeLabel, setRuntimeLabel] = useState("-- ms")
  const [isAutoRun, setIsAutoRun] = useState(true)
  const [isEngineReady, setIsEngineReady] = useState(false)
  const [isRunning, setIsRunning] = useState(false)
  const [hasResult, setHasResult] = useState(false)
  const [hasError, setHasError] = useState(false)
  const [caretPosition, setCaretPosition] = useState(starterCode.length)
  const [agentMessages, setAgentMessages] = useState(starterAgentMessages)
  const [agentInput, setAgentInput] = useState("")
  const [agentLoading, setAgentLoading] = useState(false)
  const [agentError, setAgentError] = useState("")
  const [includeCodeContext, setIncludeCodeContext] = useState(true)

  const pyodideRef = useRef(null)
  const initStartedRef = useRef(false)
  const runIdRef = useRef(0)
  const autoRunTimerRef = useRef(null)
  const editorRef = useRef(null)
  const editorHighlightRef = useRef(null)
  const lineNumbersRef = useRef(null)
  const resultShellRef = useRef(null)
  const agentLogRef = useRef(null)

  const lineCount = code.split("\n").length
  const lineNumbers = Array.from({ length: lineCount }, (_, index) => index + 1).join("\n")
  const highlightedCode = highlightPython(code)
  const activeCompletion = getActiveCompletion(code, caretPosition)
  const coderHint = getCoderHint({
    code,
    activeCompletion,
    hasError,
    hasResult,
    isEngineReady,
    isRunning,
  })

  async function runCode(source = code) {
    if (!isEngineReady || !pyodideRef.current) {
      return
    }

    const runId = ++runIdRef.current
    const startedAt = performance.now()
    const pyodide = pyodideRef.current

    setIsRunning(true)
    setResultState("Running")
    setRuntimeLabel("-- ms")

    try {
      await pyodide.loadPackagesFromImports(source)
      pyodide.globals.set("playground_source", source)
      const response = await pyodide.runPythonAsync("__luma_execute(playground_source)")

      if (runId !== runIdRef.current) {
        return
      }

      const payload = JSON.parse(response)
      const display = buildOutput(payload)
      const elapsed = `${Math.round(performance.now() - startedAt)} ms`

      setOutput(display || "No output yet. Try print() or finish with an expression.")
      setHasResult(true)
      setHasError(!payload.ok)
      setResultState(payload.ok ? "Success" : "Error")
      setRuntimeLabel(elapsed)
    } catch (error) {
      if (runId !== runIdRef.current) {
        return
      }

      const elapsed = `${Math.round(performance.now() - startedAt)} ms`
      const message = error instanceof Error ? error.message : String(error)

      setOutput(message)
      setHasResult(true)
      setHasError(true)
      setResultState("Execution error")
      setRuntimeLabel(elapsed)
    } finally {
      try {
        pyodide.globals.delete("playground_source")
      } catch {}

      if (runId === runIdRef.current) {
        setIsRunning(false)
      }
    }
  }

  useEffect(() => {
    let cancelled = false

    async function initialize() {
      if (initStartedRef.current) {
        return
      }

      initStartedRef.current = true

      try {
        await ensurePyodideScript()
        if (cancelled) {
          return
        }

        const pyodide = await window.loadPyodide({
          indexURL: PYODIDE_INDEX_URL,
        })

        if (cancelled) {
          return
        }

        pyodide.setStdin({ error: true })
        await pyodide.runPythonAsync(pythonExecutorSetup)

        if (cancelled) {
          return
        }

        pyodideRef.current = pyodide
        setIsEngineReady(true)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)

        setOutput(`Unable to start Pyodide.\n\n${message}`)
        setHasResult(true)
        setHasError(true)
        setResultState("Load error")
      }
    }

    initialize()

    return () => {
      cancelled = true
      window.clearTimeout(autoRunTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!isEngineReady || !isAutoRun) {
      return
    }

    window.clearTimeout(autoRunTimerRef.current)
    autoRunTimerRef.current = window.setTimeout(() => {
      void runCode(deferredCode)
    }, 520)

    return () => {
      window.clearTimeout(autoRunTimerRef.current)
    }
  }, [deferredCode, isAutoRun, isEngineReady])

  useEffect(() => {
    if (!resultShellRef.current || !hasResult) {
      return
    }

    resultShellRef.current.animate(
      [
        { transform: "translateY(0px)", opacity: 1 },
        { transform: "translateY(-2px)", opacity: 1 },
        { transform: "translateY(0px)", opacity: 1 },
      ],
      {
        duration: 280,
        easing: "cubic-bezier(0.2, 1, 0.22, 1)",
      },
    )
  }, [output, hasResult])

  useEffect(() => {
    if (!agentLogRef.current) {
      return
    }

    agentLogRef.current.scrollTo({
      top: agentLogRef.current.scrollHeight,
      behavior: "smooth",
    })
  }, [agentMessages, agentLoading])

  function handleEditorChange(event) {
    setCode(event.target.value)
    setCaretPosition(event.target.selectionStart)
  }

  function handleEditorScroll(event) {
    if (!lineNumbersRef.current) {
      return
    }

    lineNumbersRef.current.style.transform = `translateY(-${event.target.scrollTop}px)`

    if (editorHighlightRef.current) {
      editorHighlightRef.current.scrollTop = event.target.scrollTop
      editorHighlightRef.current.scrollLeft = event.target.scrollLeft
    }
  }

  function handleEditorSelect(event) {
    setCaretPosition(event.target.selectionStart)
  }

  function applyCompletion(completion) {
    const editor = editorRef.current

    if (!editor) {
      return
    }

    const nextValue = `${code.slice(0, completion.start)}${completion.text}${code.slice(completion.end)}`
    const nextCaret = completion.start + completion.cursorOffset

    setCode(nextValue)
    setCaretPosition(nextCaret)

    requestAnimationFrame(() => {
      editor.focus()
      editor.selectionStart = nextCaret
      editor.selectionEnd = nextCaret
    })
  }

  function handleEditorKeyDown(event) {
    if (event.key === "Tab") {
      event.preventDefault()
      const editor = editorRef.current

      if (!editor) {
        return
      }

      const start = editor.selectionStart
      const end = editor.selectionEnd
      const completion = start === end ? getActiveCompletion(editor.value, start) : null

      if (completion) {
        applyCompletion(completion)
        return
      }

      const nextValue = `${editor.value.slice(0, start)}    ${editor.value.slice(end)}`

      setCode(nextValue)
      setCaretPosition(start + 4)

      requestAnimationFrame(() => {
        editor.selectionStart = start + 4
        editor.selectionEnd = start + 4
      })
    }

    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault()
      void runCode()
    }
  }

  function handleRunClick() {
    window.clearTimeout(autoRunTimerRef.current)
    void runCode()
  }

  function handleResetClick() {
    setCode(starterCode)
    setCaretPosition(starterCode.length)

    if (editorRef.current) {
      editorRef.current.focus()
      editorRef.current.scrollTop = 0
    }

    if (lineNumbersRef.current) {
      lineNumbersRef.current.style.transform = "translateY(0px)"
    }

    if (isEngineReady) {
      window.clearTimeout(autoRunTimerRef.current)
      void runCode(starterCode)
    }
  }

  async function sendAgentQuestion(questionText) {
    const question = questionText.trim()

    if (!question || agentLoading) {
      return
    }

    const priorHistory = agentMessages

    setAgentMessages((current) => [...current, { role: "user", content: question }])
    setAgentInput("")
    setAgentError("")
    setAgentLoading(true)

    try {
      const response = await fetch("/api/python-agent", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          question,
          history: priorHistory,
          codeContext: includeCodeContext ? code : "",
          runtimeOutput: includeCodeContext ? output : "",
        }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data?.error || "The Python Agent request failed.")
      }

      setAgentMessages((current) => [
        ...current,
        { role: "assistant", content: data.answer },
      ])
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "The Python Agent could not answer right now."

      setAgentError(message)
      setAgentMessages((current) => [
        ...current,
        {
          role: "assistant",
          content: `I couldn't reach Gemini right now.\n\n${message}`,
        },
      ])
    } finally {
      setAgentLoading(false)
    }
  }

  function handleAgentSubmit(event) {
    event.preventDefault()
    void sendAgentQuestion(agentInput)
  }

  return (
    <main className="studio-page">
      <section className="workspace-card">
        <header className="workspace-header">
          <div className="workspace-copy">
            <span className="workspace-eyebrow">Live Workspace</span>
            <h1>Two vertical canvases: code and result.</h1>
            <p>
              Use auto-run for instant feedback or trigger a manual run when you want
              control.
            </p>
          </div>

          <div className="workspace-actions">
            <span className="workspace-pill">{lineCount} lines</span>

            <label className="toggle" htmlFor="autoRunToggle">
              <input
                id="autoRunToggle"
                type="checkbox"
                checked={isAutoRun}
                onChange={(event) => setIsAutoRun(event.target.checked)}
              />
              <span className="toggle__track" />
              <span className="toggle__label">Auto-run</span>
            </label>

            <button className="workspace-button workspace-button--ghost" type="button" onClick={handleResetClick}>
              Reset Demo
            </button>

            <button
              className="workspace-button workspace-button--primary"
              type="button"
              onClick={handleRunClick}
              disabled={!isEngineReady || isRunning}
            >
              {isRunning ? "Running..." : "Run Python"}
            </button>
          </div>
        </header>

        <div className="canvas-grid">
          <section className="canvas-panel">
            <div className="canvas-panel__header">
              <div>
                <span className="canvas-panel__eyebrow">Code Canvas</span>
                <h2>Python editor</h2>
              </div>

              <div className="canvas-panel__meta">
                <span className="meta-pill meta-pill--accent">Live typing</span>
                <span className="meta-pill">Cmd/Ctrl + Enter</span>
              </div>
            </div>

            <div className="editor-shell">
              <div className="editor-shell__glow" aria-hidden="true" />
              <div className="editor-gutter" aria-hidden="true">
                <pre ref={lineNumbersRef}>{lineNumbers}</pre>
              </div>

              <div className="editor-stage">
                <pre
                  ref={editorHighlightRef}
                  className="editor-highlight"
                  aria-hidden="true"
                >
                  <code dangerouslySetInnerHTML={{ __html: highlightedCode }} />
                </pre>

                <label className="sr-only" htmlFor="editor">
                  Python code editor
                </label>

                <textarea
                  id="editor"
                  ref={editorRef}
                  className="editor"
                  value={code}
                  onChange={handleEditorChange}
                  onSelect={handleEditorSelect}
                  onScroll={handleEditorScroll}
                  onKeyDown={handleEditorKeyDown}
                  spellCheck="false"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                />
              </div>
            </div>

            <div className="coder-hint">
              <div className="coder-hint__copy">
                <span className="coder-hint__eyebrow">Coder Hint</span>
                <strong>{coderHint.title}</strong>
                <p>{coderHint.message}</p>
              </div>

              <div className="coder-hint__side">
                {activeCompletion ? (
                  <span className="hint-chip">{`Tab -> ${activeCompletion.label}`}</span>
                ) : null}
                <span className="coder-hint__action">{coderHint.action}</span>
              </div>
            </div>
          </section>

          <section className="canvas-panel">
            <div className="canvas-panel__header">
              <div>
                <span className="canvas-panel__eyebrow">Result Canvas</span>
                <h2>Execution output</h2>
              </div>

              <div className="canvas-panel__meta">
                <span className="meta-pill">{resultState}</span>
                <span className="meta-pill">{runtimeLabel}</span>
              </div>
            </div>

            <div className="result-shell" ref={resultShellRef} aria-busy={isRunning}>
              {!hasResult ? (
                <div className="result-empty">
                  <span className="result-empty__title">Preparing runtime</span>
                  <p>Your output will appear here once Python finishes booting.</p>
                </div>
              ) : null}

              <pre
                className={[
                  "result-output",
                  hasResult ? "is-visible" : "",
                  hasError ? "has-error" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                aria-live="polite"
              >
                {output}
              </pre>
            </div>
          </section>
        </div>

        <section className="agent-panel">
          <div className="agent-panel__header">
            <div>
              <span className="canvas-panel__eyebrow">Your Agent</span>
              <h2>Ask PythonJung any Python question from inside the site.</h2>
            </div>

            <div className="agent-panel__badges">
              <span className="meta-pill meta-pill--accent">PythonJung Agent</span>
              <span className="meta-pill">Python help</span>
            </div>
          </div>

          <div className="agent-quick-prompts">
            {agentQuickPrompts.map((prompt) => (
              <button
                key={prompt}
                className="quick-prompt"
                type="button"
                onClick={() => void sendAgentQuestion(prompt)}
                disabled={agentLoading}
              >
                {prompt}
              </button>
            ))}
          </div>

          <div className="agent-log" ref={agentLogRef}>
            {agentMessages.map((message, index) => (
              <article
                key={`${message.role}-${index}`}
                className={[
                  "agent-message",
                  message.role === "user" ? "is-user" : "is-assistant",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                <span className="agent-message__role">
                  {message.role === "user" ? "You" : "PythonJung"}
                </span>
                <p>{message.content}</p>
              </article>
            ))}

            {agentLoading ? (
              <article className="agent-message is-assistant is-loading">
                <span className="agent-message__role">PythonJung</span>
                <p>Thinking through your Python question...</p>
              </article>
            ) : null}
          </div>

          <form className="agent-form" onSubmit={handleAgentSubmit}>
            <label className="sr-only" htmlFor="agentInput">
              Ask the Python Agent
            </label>

            <textarea
              id="agentInput"
              className="agent-input"
              value={agentInput}
              onChange={(event) => setAgentInput(event.target.value)}
              placeholder="Ask about syntax, debugging, errors, functions, loops, or your current code..."
              rows={3}
            />

            <div className="agent-form__footer">
              <label className="agent-context-toggle" htmlFor="includeCodeContext">
                <input
                  id="includeCodeContext"
                  type="checkbox"
                  checked={includeCodeContext}
                  onChange={(event) => setIncludeCodeContext(event.target.checked)}
                />
                <span>Include current code and output</span>
              </label>

              <button
                className="workspace-button workspace-button--primary"
                type="submit"
                disabled={!agentInput.trim() || agentLoading}
              >
                {agentLoading ? "Asking Gemini..." : "Ask Agent"}
              </button>
            </div>
          </form>

          {agentError ? <p className="agent-error">{agentError}</p> : null}
        </section>
      </section>
    </main>
  )
}
