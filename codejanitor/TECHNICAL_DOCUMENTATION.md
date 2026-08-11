# CodeJanitor 2.0 Technical Documentation

This document explains the CodeJanitor project from an interview-preparation point of view. It is written to help you explain what the system does, how the codebase is structured, how a scan becomes a patch, and what tradeoffs or limitations you should be ready to discuss.

## 1. Executive Summary

CodeJanitor 2.0 is an autonomous security remediation platform for Python repositories. A user enters a GitHub repository in the frontend. The backend clones the repository, builds a dependency graph, scans Python functions with an LLM-backed auditor, ranks vulnerabilities by risk, verifies selected issues with a Red Team exploit agent running inside Docker, generates a Blue Team patch, verifies the patch by re-running the exploit, and optionally creates a pull request with the fix.

The important idea is the full security loop:

```text
Repository -> Knowledge Graph -> Audit -> Prioritize -> Exploit Verification -> Patch -> Verify Patch -> Pull Request
```

The system is not just a static scanner. It tries to prove whether a vulnerability is real by executing generated verification code in an isolated Docker container. It then uses that exploit as a regression test for patch validation.

## 2. Technology Stack

| Area | Technology | Purpose |
| --- | --- | --- |
| Backend API | FastAPI, Uvicorn | HTTP API used by the frontend |
| Frontend | Next.js 14, React, TypeScript | User dashboard and remediation console |
| UI/animation | Tailwind CSS, Framer Motion, lucide-react | Security dashboard UI |
| LLM layer | LangChain, Groq, HuggingFace | Vulnerability analysis, exploit generation, patch generation |
| Parsing | Tree-sitter Python | Function/class/import extraction |
| Sandbox | Docker SDK for Python | Isolated execution of generated exploits |
| Graph context | NetworkX | Dependency graph / graph-RAG style context |
| GitHub | PyGithub, GitPython | Clone, fork, branch, commit, push, PR creation |
| Config | pydantic-settings, python-dotenv | Environment-driven configuration |
| Testing | pytest | Unit tests for parser, agents, sandbox, graph, retry logic |

## 3. Repository Structure

```text
codejanitor/
  api.py                         FastAPI server and scan/fix endpoints
  requirements.txt               Python dependencies
  frontend/                      Next.js frontend
    app/page.tsx                 Main workflow state machine
    components/                  Dashboard, terminal, remediation UI
  app/
    core/
      config.py                  Pydantic settings
      llm.py                     Groq/HuggingFace LLM client with fallback
      knowledge.py               NetworkX dependency graph
      orchestrator.py            Backend workflow coordinator
      prioritizer.py             Risk scoring and prioritization
    agents/
      auditor.py                 Static + LLM vulnerability scanner
      red_team.py                Exploit generation and verification
      blue_team.py               Patch generation and verification
    tools/
      parsing.py                 Tree-sitter function/class/import parser
      sandbox.py                 Docker execution sandbox
      github.py                  GitHub issue/PR API wrapper
      git_ops.py                 Fork/clone/branch/commit/push/PR workflow
  tests/                         Unit tests for key backend modules
  demos/                         Demo scripts
```

## 4. Backend Entry Point: `api.py`

`api.py` exposes the product to the frontend.

Main responsibilities:

- Loads `.env` from the project root.
- Starts a FastAPI app with CORS enabled for the frontend.
- Checks Docker availability during startup.
- Stores active scan sessions in the in-memory `active_sessions` dictionary.
- Provides endpoints for scanning, fixing, and session cleanup.

### API Models

```python
class ScanRequest(BaseModel):
    repo_url: str

class FixRequest(BaseModel):
    repo_url: str
    vulnerability_id: int
    vulnerability: Dict

class ScanResponse(BaseModel):
    success: bool
    vulnerabilities: List[Dict]
    summary: Dict
```

### `POST /api/scan`

This endpoint scans a GitHub repository.

Flow:

1. Converts user input into `owner/repo` using `extract_repo_name`.
2. Creates a temporary directory.
3. Clones `https://github.com/{owner}/{repo}.git` with `GitOps.clone_repo`.
4. Builds a `CodeKnowledgeBase` graph over the cloned repo.
5. Iterates over Python files with `repo_path.rglob("*.py")`.
6. Skips `.git` and `__pycache__`.
7. Calls `RepositoryAuditor.scan_file(relative_path, content)`.
8. Converts vulnerable findings into frontend-friendly objects:

```json
{
  "id": 1,
  "file": "src/example.py",
  "title": "SQL Injection",
  "type": "SQL Injection",
  "severity": "critical",
  "line": 12,
  "riskScore": 9,
  "description": "...",
  "function": "get_user"
}
```

9. Sorts issues by `riskScore`.
10. Stores the cloned repo, knowledge graph, and issues in `active_sessions`.
11. Returns vulnerabilities plus summary counts.

### `POST /api/fix`

This endpoint performs live remediation for one vulnerability and streams newline-delimited JSON logs back to the frontend.

Important design detail: the fix operation runs in a background thread and pushes log messages into a `queue.Queue`. FastAPI returns a `StreamingResponse` with media type `application/x-ndjson`.

High-level flow:

1. Resolve or create a session for the repo.
2. Initialize `DockerSandbox`, `LLMClient`, `RedTeamAgent`, `BlueTeamAgent`, and `GitOps`.
3. Read the vulnerable file from the cloned repo.
4. Red Team phase:
   - Build vulnerability details.
   - Retrieve graph context via `knowledge_base.get_context(file, depth=1)`.
   - Call `red_team.run_validation(...)`.
   - Stop if the exploit is not verified.
5. Blue Team phase:
   - Extract `exploit_code` from Red Team thought process.
   - Call `blue_team.patch_and_verify(...)`.
   - Stop if the patch cannot be verified.
6. PR phase:
   - Call `git_ops.create_pr_for_fix(...)`.
   - Return the PR URL if creation succeeds.

The final stream message looks like:

```json
{"success": true, "pr_url": "https://github.com/owner/repo/pull/123"}
```

### `DELETE /api/session/{repo}`

Cleans up a stored scan session and removes the temporary directory.

## 5. Configuration Layer

File: `app/core/config.py`

The `Settings` class uses `pydantic-settings` to load configuration from environment variables or `.env`.

Important settings:

| Setting | Default | Purpose |
| --- | --- | --- |
| `GROQ_API_KEY` | empty | Primary LLM authentication |
| `GITHUB_TOKEN` | empty | GitHub clone/fork/PR operations |
| `llm_model` | `llama-3.3-70b-versatile` | Primary Groq model |
| `llm_temperature` | `0.1` | Low temperature for deterministic security output |
| `docker_image` | `python:3.11-slim` | Sandbox image |
| `docker_timeout` | `15` | Execution timeout |
| `docker_memory_limit` | `512m` | Container memory cap |
| `docker_network_disabled` | `True` | Blocks network access in sandbox |

`get_settings()` returns a singleton settings object. `reload_settings()` forces a reload, used by the API startup path.

## 6. LLM Layer

File: `app/core/llm.py`

The LLM layer wraps model access behind `LLMClient`.

### Primary and Fallback Models

Tier 1:

- Provider: Groq
- Default model: `llama-3.3-70b-versatile`

Tier 2:

- Provider: HuggingFace Serverless
- Repo/model in code: `meta-llama/Llama-3.2-3B-Instruct`

`completion_with_fallback()` tries Groq first. If the primary call fails, it logs the failure and attempts the HuggingFace fallback.

### Vulnerability Analysis Prompt

`LLMClient.analyze_vulnerability(function_code)` asks the model to return strict JSON:

```json
{
  "vulnerable": true,
  "risk_score": 8,
  "type": "SQL Injection",
  "description": "Detailed explanation"
}
```

It strips Markdown fences, attempts JSON parsing, falls back to regex extraction, validates required fields, clamps `risk_score` to `0-10`, and coerces `vulnerable` to a boolean.

Interview point: this layer isolates model-provider details from the agents. The rest of the system can call `llm.invoke()` or `llm.analyze_vulnerability()` without knowing whether Groq or HuggingFace handled the request.

## 7. Parser Layer

File: `app/tools/parsing.py`

`CodeParser` uses Tree-sitter Python to parse source code.

Capabilities:

- Extract functions with name, code, start line, end line, and docstring.
- Extract classes.
- Extract top-level import statements.

The auditor depends on `parse_functions()` because CodeJanitor scans at function granularity. This keeps prompts smaller and makes vulnerability findings easier to map back to specific lines.

Example output:

```python
{
    "name": "login",
    "code": "def login(...): ...",
    "start_line": 10,
    "end_line": 25,
    "docstring": "Authenticate user",
    "node_type": "function"
}
```

## 8. Knowledge Graph / Graph-RAG Context

File: `app/core/knowledge.py`

`CodeKnowledgeBase` builds a directed dependency graph using NetworkX.

Graph model:

- Nodes are Python files, stored as relative paths.
- Edges represent imports.
- If `auth.py` imports `db.py`, the graph has `auth.py -> db.py`.

Main methods:

- `build_graph(repo_path)`: finds Python files and processes each one.
- `_extract_imports(...)`: uses Tree-sitter to find import nodes.
- `_resolve_import(...)`: resolves absolute and relative imports.
- `get_context(file_path, depth=1)`: returns imported dependency files plus the target file.
- `get_dependents(file_path)`: reverse lookup for files that import the target.
- `get_graph_stats()`: returns file/import counts and graph metrics.
- `visualize_dependencies(...)`: text tree of dependencies.

Context output format:

```text
=== Context: app/db.py ===
...dependency code...

=== Target: app/auth.py ===
...target file code...
```

Why this matters:

An LLM analyzing one isolated function may miss sanitizers, wrappers, helper functions, or dangerous imported code. The knowledge graph gives the Red Team and Blue Team dependency-aware context, improving exploit generation and patch quality.

Known limitation:

Import resolution is filesystem heuristic based. It does not fully emulate Python packaging, virtual environments, dynamic imports, or installed third-party modules.

## 9. Auditor Agent

File: `app/agents/auditor.py`

`RepositoryAuditor` performs the first security pass.

Flow for `scan_file(file_path, content)`:

1. Uses `CodeParser.parse_functions(content)`.
2. Sends each function to `llm.analyze_vulnerability`.
3. Adds file path, function name, and line numbers.
4. Returns one finding per function.

Flow for `scan_directory(directory)`:

1. Finds Python files matching `**/*.py`.
2. Skips excluded paths such as `__pycache__`, `venv`, and `.venv`.
3. Reads each file.
4. Calls `scan_file`.
5. Aggregates all findings.

The auditor can also create GitHub issues through `create_github_issues()`, but the main API scan path currently returns findings to the frontend rather than directly creating issues.

## 10. Prioritization Engine

File: `app/core/prioritizer.py`

`IssuePrioritizer` converts raw findings into action priority.

Core rules:

- Verified vulnerabilities get a score boost.
- Verified vulnerabilities with exploit proof become score `10`.
- High-scoring unverified issues remain important.
- Medium unverified issues are slightly demoted.
- Low unverified findings can be treated as likely false positives.

`calculate_risk(...)` returns:

```python
{
    "final_score": 10,
    "label": "CRITICAL - VERIFIED WITH EXPLOIT",
    "action_recommended": "Fix immediately - working exploit exists",
    "priority": "CRITICAL"
}
```

Verification strategies:

- `all`: verify everything.
- `smart`: verify issues with score `>= 7`.
- `critical`: verify issues with score `>= 8`.
- `none`: skip Red Team verification.

## 11. Red Team Agent

File: `app/agents/red_team.py`

The Red Team verifies whether a reported vulnerability is real.

Primary method: `run_validation(target_file, vulnerability_details, context_code=None)`

It follows a Kill Chain prompt:

1. `recon`: analyze code, imports, data flow, and vulnerability location.
2. `plan`: describe how to prove the issue.
3. `exploit_code`: produce Python code that prints `EXPLOIT_SUCCESS` only when the vulnerability is confirmed.

The expected LLM output is strict JSON:

```json
{
  "recon": "...",
  "plan": "...",
  "exploit_code": "import sys\nsys.path.insert(0, '.')\n..."
}
```

### Iterative Failure Memory

`run_validation()` attempts up to three exploit generations. If an attempt fails, it records:

- attempted strategy
- exploit snippet
- stdout
- stderr
- exit code

This attempt history is injected into the next prompt with instructions not to repeat failed strategies. This is an important interview talking point because it shows the system is not a simple one-shot LLM call.

### Exploit Execution

`_execute_exploit(...)` runs the generated exploit inside `DockerSandbox`.

If `context_code` contains graph sections such as `=== Context: ... ===`, the Red Team parses those sections and injects each file into the container. That lets exploit code import or inspect the actual target file and dependencies.

### Verification Decision

`_analyze_exploit_result(...)` treats an exploit as verified if:

- stdout contains `EXPLOIT_SUCCESS`, or
- output contains known exploit indicators such as `uid=`, `/etc/passwd`, `<script>`, etc., or
- the code exits successfully and produces output.

It treats the exploit as failed if:

- stdout contains `EXPLOIT_FAILED`, or
- the process exits with a non-zero code.

One caveat to discuss: the fallback rule "exit 0 with any output means success" can be too permissive and may create false positives. A stronger production design would require explicit success markers or structured assertions.

## 12. Blue Team Agent

File: `app/agents/blue_team.py`

The Blue Team generates and verifies security patches.

Primary method:

```python
patch_and_verify(
    target_file,
    current_content,
    exploit_code,
    vulnerability_type,
    vulnerability_description="",
    max_attempts=3
)
```

Workflow:

1. Run the Red Team exploit against the original vulnerable code.
2. If the exploit does not work on the original, stop as a likely false positive.
3. Retrieve graph context with `knowledge_base.get_context(target_file, depth=1)`.
4. Ask the LLM to return the complete fixed source file.
5. Run the same exploit against the patched code.
6. If the exploit fails, the patch is considered verified.
7. If the exploit still succeeds, record failure details and retry up to three times.

This is Test-Driven Repair:

```text
Exploit succeeds on old code -> generate patch -> exploit must fail on new code
```

### Patch Prompt Rules

The patch prompt tells the model to:

- return only complete fixed code
- preserve imports and function signatures
- maintain behavior except for the vulnerability
- use secure coding practices
- avoid explanatory Markdown
- ensure syntactically valid Python

It includes examples for SQL injection, command injection, path traversal, insecure deserialization, weak hashing, hardcoded credentials, and debug logging.

### Blue Team Limitation

The verification mainly checks whether the Red Team exploit fails. It does not run the target repository's full test suite. In production, you would combine exploit verification with existing unit/integration tests to reduce regression risk.

## 13. Docker Sandbox

File: `app/tools/sandbox.py`

`DockerSandbox` safely executes generated Python code.

Important features:

- Uses Docker SDK.
- Default image is `python:3.11-slim`.
- Network is disabled by default.
- Memory limit defaults to `512m`.
- Temporary containers are removed after execution.
- Supports injecting multiple files into `/workspace`.

Execution flow:

1. Create a container that stays alive briefly.
2. Start the container.
3. Build a tar archive from a dictionary of files.
4. Inject files with `container.put_archive`.
5. Run a command like `python main.py`.
6. Capture stdout, stderr, and exit code.
7. Stop and remove the container.

`run_python(code, dependencies)` creates:

```python
files = {"main.py": code}
files.update(dependencies)
```

Then it calls `run_in_context("python main.py", files=files)`.

Security interview point:

Docker isolation reduces risk but does not make arbitrary code execution perfectly safe. A hardened production deployment should use isolated runners, strict seccomp/AppArmor profiles, resource limits, no privileged containers, and careful Docker daemon access controls.

## 14. GitHub and Git Operations

Files:

- `app/tools/github.py`
- `app/tools/git_ops.py`

### `GitHubManager`

Handles GitHub API operations:

- create issues
- list existing issues
- deduplicate by issue title
- add comments
- close issues
- get repository information
- create pull requests

It requires `GITHUB_TOKEN`.

### `GitOps`

Handles repository workflow:

- clone repositories
- fork repositories
- create branches
- commit changes
- push branches
- create pull requests

The main method is `create_pr_for_fix(...)`.

PR workflow:

```text
Original repo URL
  -> extract owner/repo
  -> fork original repo to authenticated user
  -> clone fork
  -> create branch codejanitor/fix-<issue_number>
  -> write patched file
  -> commit
  -> push branch to fork
  -> open PR from fork branch to original main
```

If PR creation fails, `create_pr_for_fix` logs the error and returns `None` rather than crashing the whole remediation flow.

## 15. Orchestrator

File: `app/core/orchestrator.py`

`JanitorOrchestrator` is a programmatic workflow coordinator. The FastAPI endpoint currently performs parts of the flow directly, but the orchestrator contains the reusable end-to-end backend logic.

Main methods:

- `scan_and_prioritize(...)`: build graph, audit directory, prioritize findings.
- `validate_issue(...)`: run Red Team validation and update the issue with verification details.
- `validate_all_issues(...)`: validate issues according to strategy.
- `run_full_audit_and_prioritize(...)`: scan, prioritize, validate, summarize, report.
- `create_github_issues_for_verified(...)`: create GitHub issues for selected vulnerabilities.
- `run_fix_job(...)`: clone repo, verify vulnerability, generate patch, create PR.

The orchestrator is useful for CLI demos and future backend refactoring because it centralizes the intended workflow.

## 16. Frontend Architecture

Frontend path: `frontend/`

The UI is a Next.js 14 app using React state, TypeScript, Tailwind CSS, Framer Motion, and lucide icons.

### Main Page State Machine

File: `frontend/app/page.tsx`

The main dashboard uses this workflow enum:

```typescript
enum WorkflowStage {
  IDLE = 'IDLE',
  SCANNING = 'SCANNING',
  STRATEGY_SELECTION = 'STRATEGY_SELECTION',
  MANUAL_SELECTION = 'MANUAL_SELECTION',
  LIVE_OPS = 'LIVE_OPS',
  SUCCESS = 'SUCCESS',
}
```

User journey:

1. `IDLE`: user enters a GitHub repo.
2. `SCANNING`: scanning overlay appears while `/api/scan` runs.
3. `STRATEGY_SELECTION`: user chooses auto or manual remediation.
4. `MANUAL_SELECTION`: user selects vulnerabilities to fix.
5. `LIVE_OPS`: remediation console streams Red Team, Blue Team, and PR logs.
6. `SUCCESS`: user sees fixed count and PR links.

### Frontend API Calls

`scanRepository(repoUrl)` calls:

```typescript
POST ${API_BASE_URL}/api/scan
```

`RemediationConsole` calls:

```typescript
POST ${API_BASE_URL}/api/fix
```

Default API URL:

```typescript
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
```

### Key Components

| Component | Purpose |
| --- | --- |
| `CommandBar` | Repository input |
| `ScanningOverlay` | Animated scan state |
| `StrategySelector` | Auto vs manual remediation |
| `SelectableVulnerabilityList` | Sortable/selectable vulnerability cards |
| `RemediationConsole` | Live Red Team / Blue Team terminal stream |
| `BentoGrid` / `BentoCard` | Metrics cards |
| `HelpWidget` | UI help widget |

### Remediation Console

File: `frontend/components/RemediationConsole.tsx`

This component reads the streaming NDJSON response from `/api/fix`:

1. Sends the vulnerability and repo info.
2. Gets `response.body.getReader()`.
3. Decodes chunks with `TextDecoder`.
4. Splits by newline.
5. Parses each line as JSON.
6. Routes messages by phase:
   - `init` / `red_team` -> Red Team panel
   - `blue_team` / `pr` -> Blue Team panel
   - final `{success, pr_url}` -> complete state

This is how the frontend shows live operational logs instead of waiting for a single final HTTP response.

## 17. Complete End-to-End Flow

### Scan Flow

```text
User enters repo
  -> Frontend POST /api/scan
  -> Backend clones repo
  -> Knowledge graph indexes Python files/imports
  -> Auditor extracts functions with Tree-sitter
  -> LLM analyzes each function
  -> Vulnerable findings normalized for frontend
  -> Issues sorted by risk
  -> Frontend displays results
```

### Fix Flow

```text
User selects vulnerability
  -> Frontend POST /api/fix
  -> Backend reads target file
  -> Knowledge graph provides file + dependency context
  -> Red Team generates recon/plan/exploit JSON
  -> Docker runs exploit
  -> If exploit fails, stop as unverified
  -> Blue Team confirms exploit works on original code
  -> Blue Team generates patched file
  -> Docker reruns exploit against patched file
  -> If exploit fails, patch is accepted
  -> GitOps forks/clones/branches/commits/pushes
  -> GitHub PR is created
  -> Frontend shows PR link
```

## 18. Data Contracts

### Auditor Finding

```python
{
    "file": "app/auth.py",
    "function": "login",
    "start_line": 10,
    "end_line": 25,
    "vulnerable": True,
    "risk_score": 9,
    "type": "SQL Injection",
    "description": "..."
}
```

### Frontend Vulnerability

```typescript
interface Vulnerability {
  id: number;
  title: string;
  file: string;
  line: number;
  type: string;
  riskScore: number;
  description?: string;
  function?: string;
  severity?: string;
}
```

### Red Team Result

```python
{
    "verified": True,
    "thought_process": {
        "recon": "...",
        "plan": "...",
        "exploit_code": "..."
    },
    "output": "EXPLOIT_SUCCESS: ...",
    "error": "",
    "attempts": 1
}
```

### Blue Team Result

```python
{
    "success": True,
    "patched_content": "...complete file...",
    "verification_output": "EXPLOIT_FAILED: ...",
    "attempts": 1,
    "error": ""
}
```

### Streaming Log Message

```json
{"phase": "red_team", "message": "> PHASE 1: RECONNAISSANCE", "type": "recon"}
```

## 19. Setup and Running

### Backend

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Create `.env` in the project root:

```env
GROQ_API_KEY=your_groq_key
GITHUB_TOKEN=your_github_token
HUGGINGFACEHUB_API_TOKEN=optional_fallback_token
API_PORT=8000
```

Start the API:

```powershell
python api.py
```

or:

```powershell
uvicorn api:app --reload --port 8000
```

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

Open:

```text
http://localhost:3000
```

Optional frontend env:

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
```

### Docker

Docker Desktop must be running. The sandbox uses `python:3.11-slim` by default and will try to pull it if missing.

## 20. Tests

Tests live in `tests/`.

Important test files:

| Test file | Purpose |
| --- | --- |
| `test_sandbox.py` | Docker sandbox and file injection |
| `test_auditor.py` | Parser + auditor behavior |
| `test_red_team_priority.py` | Red Team and prioritization |
| `test_red_team_killchain.py` | Kill Chain exploit generation flow |
| `test_blue_team.py` | Patch and verification behavior |
| `test_knowledge_graph.py` | Dependency graph and context retrieval |
| `test_llm_fallback.py` | LLM fallback behavior |
| `test_smart_retry.py` | Iterative retry / failure-memory behavior |

Run:

```powershell
pytest -q
```

Some tests may require Docker or mocked LLM behavior depending on how they are written.

## 21. Security Considerations

Strong parts:

- Generated exploit code is isolated inside Docker.
- Docker network is disabled by default.
- Containers have memory limits.
- Containers are cleaned up after execution.
- PR workflow uses forks, so the system does not need direct write access to the original public repo.
- The patch must be validated against the same exploit that proved the issue.

Risks and caveats:

- Docker is not a perfect sandbox if the host Docker daemon is exposed or misconfigured.
- LLM-generated code can be incorrect, overbroad, or unsafe.
- The system currently does not run the target repo's own test suite after patching.
- The Red Team success heuristic can be too broad if any successful output is treated as exploit success.
- The API stores scan sessions in memory, so sessions disappear on server restart.
- Temporary cloned repositories can contain untrusted code and should be handled carefully.
- GitHub tokens must be protected because they can fork, push, and create PRs.

## 22. Current Limitations

- The parser and scanner are focused on Python, even though dependencies mention future Tree-sitter JavaScript support.
- Import resolution does not fully model Python packaging.
- No persistent database for sessions, scans, findings, or PR history.
- No authentication around the FastAPI API.
- No queue system for long-running jobs beyond local threads.
- No full CI execution on generated patches.
- No semantic dataflow analysis beyond LLM reasoning and dependency context.
- Frontend contains some debug UI/logging in `RemediationConsole`.
- README and some existing docs have encoding artifacts, so this technical doc should be treated as the clean reference.

## 23. How to Explain This Project in an Interview

### 30-second version

CodeJanitor is an AI-assisted security remediation platform. It scans a GitHub Python repository, extracts functions using Tree-sitter, uses an LLM to identify vulnerabilities, ranks them by risk, verifies important ones by generating and running exploits in Docker, then generates patches and verifies the exploit no longer works. Finally, it can create a fork-based GitHub pull request with the fix. The key idea is closing the loop from detection to verified remediation.

### Architecture answer

The project has a FastAPI backend, a Next.js frontend, and modular backend agents. The backend has a parser, a graph-based knowledge base, an LLM client with fallback, an auditor, a Red Team verifier, a Blue Team patcher, a Docker sandbox, and GitHub/Git operations. The frontend is a workflow state machine that calls `/api/scan`, displays ranked vulnerabilities, and streams `/api/fix` logs into a Red Team / Blue Team terminal UI.

### Why Tree-sitter?

Tree-sitter gives robust syntax-aware parsing. Instead of using regex, the project extracts real function nodes with accurate line numbers and code ranges. That makes LLM prompts smaller and findings easier to map back to source code.

### Why a knowledge graph?

A vulnerability often depends on helper functions, imports, or wrappers. The graph maps which files import which other files and lets the agents retrieve target-plus-dependency context. This reduces isolated-function hallucinations and helps the Red Team and Blue Team understand real code paths.

### Why Docker?

The Red Team executes generated exploit code. Running that directly on the host would be dangerous. Docker provides process isolation, memory limits, cleanup, and network disabling. It is not perfect security, but it is much safer than host execution and appropriate for a prototype.

### What is Test-Driven Repair here?

The exploit becomes the test. First, CodeJanitor confirms the exploit succeeds against the original code. Then the Blue Team generates a patch. The patch is accepted only if the same exploit fails against the patched code.

### What makes it more than a wrapper around an LLM?

The system has structured parsing, graph context, iterative Red Team exploit attempts, sandbox execution, patch verification, risk prioritization, streaming UI, and GitHub PR automation. The LLM is one component inside a larger verification workflow.

## 24. Likely Interview Questions

### What problem does CodeJanitor solve?

It reduces the manual work of security triage and remediation. Instead of only reporting possible vulnerabilities, it tries to verify them with executable proofs and then generate verified patches.

### What is the most important design decision?

Using exploit verification as the bridge between detection and repair. The same proof that confirms the vulnerability is reused to validate that the patch blocks it.

### How does the project avoid false positives?

It does not rely only on the auditor. High-risk issues can be verified by the Red Team. If an exploit cannot confirm the issue, the fix workflow stops and treats it as unverified.

### How does the system handle LLM failures?

The LLM layer has provider fallback. The Red Team and Blue Team also keep failure memory across attempts, so later prompts include what failed and ask the model to try a different strategy.

### What would you improve for production?

Add authentication, persistent storage, a real job queue, stricter sandbox hardening, full repository test execution, better static/dataflow analysis, explicit exploit assertion schemas, multi-language support, and observability around each remediation job.

### What part are you most proud of?

The closed-loop workflow: graph-aware detection, sandboxed exploit verification, test-driven patching, and fork-based PR creation. It demonstrates an end-to-end security automation system rather than just a scanner.

### What is the biggest risk?

Trusting LLM-generated exploit and patch code too much. The project mitigates this with Docker and exploit-based verification, but production use still needs human review and stronger test coverage.

## 25. File-by-File Quick Reference

| File | What to say in interview |
| --- | --- |
| `api.py` | FastAPI bridge between UI and backend agents. Implements scan/fix/session endpoints and streaming logs. |
| `app/core/config.py` | Centralized environment configuration using Pydantic settings. |
| `app/core/llm.py` | Provider-agnostic LLM client with Groq primary and HuggingFace fallback. |
| `app/core/knowledge.py` | NetworkX dependency graph that provides graph-RAG context. |
| `app/core/prioritizer.py` | Converts raw risk and Red Team verification into final priority. |
| `app/core/orchestrator.py` | Reusable coordinator for scan, validate, report, and fix workflows. |
| `app/agents/auditor.py` | Extracts functions and asks the LLM for vulnerability JSON. |
| `app/agents/red_team.py` | Generates Kill Chain exploit JSON and executes it in Docker. |
| `app/agents/blue_team.py` | Generates patches and verifies them by re-running exploits. |
| `app/tools/parsing.py` | Tree-sitter parser for functions/classes/imports. |
| `app/tools/sandbox.py` | Docker sandbox with file injection. |
| `app/tools/git_ops.py` | Fork-based PR automation. |
| `app/tools/github.py` | GitHub issue and PR API helper. |
| `frontend/app/page.tsx` | Main React workflow state machine. |
| `frontend/components/RemediationConsole.tsx` | Streams live fix logs from `/api/fix`. |

## 26. Mental Model to Memorize

Think of CodeJanitor as three loops:

1. Analysis loop:

```text
Tree-sitter -> LLM auditor -> findings
```

2. Verification loop:

```text
Finding -> Red Team prompt -> Docker exploit -> verified/unverified
```

3. Repair loop:

```text
Verified exploit -> Blue Team patch -> Docker exploit replay -> PR
```

If you can explain those three loops clearly, you can explain the whole project.
