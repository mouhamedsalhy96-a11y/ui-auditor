# UI/UX AI Auditor

An automated, AI-powered design telemetry and layout inspection tool built for front-end engineers and UI designers. 

This application allows users to upload interface screenshots and utilizes vision models to instantly identify objective structural flaws, WCAG contrast failures, and spacing inconsistencies. 

## Features
* **Automated Layout Auditing:** Detects typography, alignment, contrast, and spacing issues using OpenAI's `gpt-4o` Vision model.
* **Interactive Workspace:** Maps exact coordinate bounding boxes directly over the uploaded UI layout for visual debugging.
* **Contextual Code Resolution:** Generates precise, production-ready CSS/Tailwind snippets to resolve identified UI friction.
* **AI Mentor Chat:** Includes a contextual, issue-specific chat interface to ask technical questions about the proposed fixes.
* **Agency PDF Export:** Generates downloadable, client-ready PDF reports detailing the audit results, captured layout, and codebase fixes.

## Tech Stack
* **Framework:** SvelteKit (Svelte 5)
* **AI Integration:** OpenAI API (`gpt-4o`)
* **Export Engine:** `html2canvas` & `jspdf`
* **Language:** TypeScript