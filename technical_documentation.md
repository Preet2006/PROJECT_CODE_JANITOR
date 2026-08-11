# CodeJanitor: Technical Documentation & Architecture

This document provides a deep dive into the technical stack, architecture, and specific technologies used to build CodeJanitor. It is designed to explain *what* tools were chosen and *why* they were used.

---

## 1. High-Level Architecture

CodeJanitor operates on a decoupled Client-Server architecture:
*   **Frontend (Client):** A React-based Single Page Application (SPA) responsible for user interaction, orchestrating the workflow stages, and rendering live streaming logs.
*   **Backend (Server):** A Python-based API responsible for orchestrating LLM agents, managing Docker sandboxes, executing git operations, and streaming real-time status updates back to the client.

Communication between the frontend and backend happens via standard REST API calls for static actions (like scanning) and **NDJSON (Newline Delimited JSON) Streaming** for long-running, live-updating processes (like the remediation loop).

---

## 2. Frontend Technology Stack

The frontend is built to feel like a premium, modern developer tool (hacker-aesthetic).

*   **Framework: Next.js (React)**
    *   *Why:* Next.js provides a robust routing system, easy API integration, and excellent developer experience. We primarily use it as a React SPA host.
*   **Styling: Tailwind CSS**
    *   *Why:* Utility-first CSS allows for rapid styling without leaving the component files. We heavily utilize custom CSS variables (HSL color spaces) for a cohesive dark theme, glassmorphism (`backdrop-blur`), and precise layouts.
*   **Animations: Framer Motion**
    *   *Why:* Standard CSS transitions can be clunky for complex entering/exiting of components. Framer Motion handles smooth mounting/unmounting (using `<AnimatePresence>`), layout shifts, and micro-animations (like pulsing glows and spring physics on buttons) that give the app a premium feel.
*   **Icons: Lucide React**
    *   *Why:* A clean, consistent SVG icon library that fits the technical aesthetic.
*   **Key Components:**
    *   `RemediationConsole.tsx`: The core "Live Ops" terminal. It parses the NDJSON stream from the backend and updates the Red/Blue team logs in real-time.
    *   `BentoGrid.tsx`: A modern, grid-based layout component used to display risk metrics and scan results cleanly.

---

## 3. Backend Technology Stack

The backend is the brain of the operation, handling intense orchestration tasks.

*   **Framework: FastAPI (Python)**
    *   *Why:* FastAPI is extremely fast, natively supports asynchronous programming (`async`/`await` - crucial for non-blocking I/O during LLM calls and Docker executions), and handles streaming responses beautifully.
*   **LLM Integration: Groq & Custom Prompts**
    *   *Why:* Groq provides ultra-fast inference for Large Language Models (LLMs). Speed is critical because the remediation loop requires multiple sequential LLM calls (generate exploit -> generate patch).
    *   *Implementation:* The backend uses structured prompts to enforce specific output formats (like asking the LLM to output pure code without markdown wrappers) to ensure the scripts can be executed directly in the sandbox.
*   **Sandboxing Engine: Docker (Python Docker SDK)**
    *   *Why:* We must execute untrusted, AI-generated exploit code. Doing this on the host machine is a massive security risk.
    *   *Implementation:* The `app.tools.sandbox` module uses the Docker daemon to spin up ephemeral containers. It uses `tar` archives to inject the vulnerable code and the exploit script into the container, executes the script, captures `stdout`/`stderr`, and destroys the container immediately after.
*   **Version Control Integration: PyGithub & Git CLI**
    *   *Why:* CodeJanitor needs to modify code and submit it back to the developers.
    *   *Implementation:* The `app.tools.git_ops` module uses a combination of the local `git` CLI (for cloning, branching, committing, pushing) and `PyGithub` (to interact with the GitHub API for opening formal Pull Requests). It handles authentication securely via personal access tokens.

---

## 4. Deep Dive: API Streaming (NDJSON)

One of the most complex technical implementations is how the frontend receives live updates while the backend is working. 

Standard HTTP requests wait for a process to finish entirely before returning a response. Since fixing a vulnerability involves LLM generation and Docker execution, a request could take 30-60 seconds. Waiting that long would result in a terrible User Experience (UX).

**The Solution:**
1.  The FastAPI backend endpoint (`/api/fix`) returns a `StreamingResponse`.
2.  As the backend agents (Red/Blue teams) complete tasks, they `yield` JSON strings appended with a newline character (`\n`).
3.  The frontend `fetch` call reads the response stream chunk by chunk using a `TextDecoder`.
4.  It splits the chunks by `\n`, parses the JSON objects, and dynamically updates the React state (adding lines to the terminal UI) instantly, long before the entire HTTP request formally closes.

---

## 5. Security & Isolation Considerations

*   **Network Isolation:** The Docker sandboxes used for exploit verification are configured to prevent outgoing network access to protect the host and external networks from rogue AI-generated payloads.
*   **Ephemeral Environments:** Workspaces and Docker containers are spun up dynamically and destroyed immediately after use, ensuring no state or malicious code persists between runs.
*   **Token Management:** GitHub access tokens are loaded securely via environment variables (`.env`) and are never exposed to the frontend or logged in plain text.
