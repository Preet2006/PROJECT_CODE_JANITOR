# CodeJanitor: Comprehensive Project Flow Guide

This document is designed to help you prepare for your viva/interview. It covers the core problem we are solving, the conceptual approach, and the step-by-step flow of how the entire system operates.

---

## 1. The Problem Statement

**The Status Quo:** Modern software development relies heavily on Static and Dynamic Application Security Testing (SAST/DAST) tools. While these tools are good at finding potential issues, they suffer from two major flaws:
1. **False Positives & Alert Fatigue:** They often flag theoretical issues that aren't actually exploitable in the real world. Security teams waste hours verifying them.
2. **Lack of Remediation:** They tell you *what* is broken, but rarely provide the actual code to fix it. Developers have to stop feature work to research and patch vulnerabilities.

**The CodeJanitor Solution:** CodeJanitor acts as an **Autonomous Security Engineer**. It goes beyond traditional scanning by actually *proving* a vulnerability is exploitable, writing a patch for it, verifying the patch works, and automatically opening a Pull Request (PR) on GitHub.

---

## 2. Core Concepts: The Red Team & Blue Team

CodeJanitor uses an adversarial AI agent framework inspired by cybersecurity exercises:

*   **The Red Team (Offensive):** Think of this as the attacker. Its job is to look at a piece of vulnerable code, understand the flaw, and write a malicious payload (an exploit) to prove the vulnerability is real.
*   **The Blue Team (Defensive):** Think of this as the defender. Once the Red Team proves a flaw exists, the Blue Team analyzes the vulnerability, writes secure replacement code (a patch), and ensures the patch doesn't break the application.

*The magic happens in the sandbox: The Red Team attacks the Blue Team's patch. If the attack fails, the patch is verified as secure.*

---

## 3. The End-to-End Workflow (Orchestration)

Here is the exact step-by-step orchestration of what happens when a user uses CodeJanitor.

### Phase 1: Initiation & Reconnaissance (Scanning)
1.  **User Input:** The user enters a GitHub repository URL (e.g., `owner/repo`) in the frontend interface.
2.  **Reconnaissance:** The backend clones the repository and performs a static analysis scan to identify potential vulnerabilities (e.g., SQL injections, Command Injections, Path Traversals).
3.  **Reporting:** The backend returns a list of detected vulnerabilities, including file paths, line numbers, and a calculated risk score (CVSS). The frontend displays these in a beautiful UI.

### Phase 2: Strategy Selection
1.  The user is presented with the threats and chooses a remediation strategy:
    *   **Auto Prioritization:** The AI automatically selects the most critical vulnerabilities and queues them for fixing.
    *   **Manual Selection:** The user hand-picks which specific vulnerabilities they want to patch.

### Phase 3: The Live Remediation Loop (The Core Engine)
For each selected vulnerability, the system orchestrates the following loop. During this entire phase, the backend streams live logs to the frontend's "Live Ops" terminal.

**Step 3A: Red Team Exploitation (Verification)**
1.  **Context Gathering:** The backend extracts the vulnerable code snippet from the repository.
2.  **Payload Generation:** The Red Team LLM is prompted to write a Proof-of-Concept (PoC) exploit script (e.g., `main.py`) specifically tailored to attack the vulnerable code.
3.  **Sandboxed Execution:** 
    *   The system spins up a secure, isolated Docker container.
    *   It places the vulnerable code and the Red Team's exploit script inside the container.
    *   It executes the exploit.
4.  **Confirmation:** If the exploit succeeds and prints a specific success marker (e.g., `EXPLOIT_SUCCESS`), the vulnerability is confirmed as a true positive.

**Step 3B: Blue Team Patching (Remediation)**
1.  **Patch Generation:** The Blue Team LLM is prompted with the vulnerable code and the successful exploit. It is tasked with writing a secure replacement patch.
2.  **Patch Application:** The original vulnerable file in the temporary workspace is overwritten with the Blue Team's patched code.

**Step 3C: Regression & Verification Testing**
1.  **Re-execution:** The system uses the Docker sandbox again. This time, it places the *patched* code and the *original* Red Team exploit script into the container.
2.  **Verification:** The exploit is executed again. If the patch is successful, the exploit should now fail (e.g., outputting `EXPLOIT_FAILED`). This mathematically proves the vulnerability has been mitigated.

### Phase 4: Git Operations & PR Creation
Once a patch is verified by the sandbox, the system moves to automate the deployment of the fix:
1.  **Branching:** The backend creates a new, uniquely named Git branch (e.g., `codejanitor/fix-1-1786400061`).
2.  **Committing:** The patched file is committed to the local clone with a descriptive commit message.
3.  **Pushing:** The branch is force-pushed to the GitHub repository (often a fork to ensure permissions).
4.  **PR Creation:** The system uses the GitHub API to open a formal Pull Request against the main branch, including details about the security fix.
5.  **Completion:** The frontend receives the PR URL, displays a success card, and provides a direct link to GitHub.

---

## 4. Expected Interview Questions & How to Answer

*   **Q: Why use Docker for the exploits?**
    *   *Answer:* Executing AI-generated malware/exploits on the host machine is incredibly dangerous. Docker provides an ephemeral, isolated sandbox with restricted network and filesystem access, ensuring the host system cannot be compromised during the verification phase.
*   **Q: How do you handle LLM hallucinations when generating code?**
    *   *Answer:* This is exactly why we have the Red Team/Blue Team loop. We don't blindly trust the LLM's patch. We verify it by running the exploit against it. If the LLM hallucinates a bad patch, the exploit will still succeed (or the code will crash), and the system can retry or abort rather than pushing broken code.
*   **Q: How does the frontend update in real-time?**
    *   *Answer:* The backend API uses a streaming response (NDJSON / Server-Sent Events). As the agents perform steps (generating exploits, running Docker, creating PRs), the backend yields JSON objects immediately, which the frontend parses and displays in the terminal components without waiting for the whole process to finish.
