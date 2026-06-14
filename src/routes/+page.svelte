<script lang="ts">
  import html2canvas from 'html2canvas';
  import { jsPDF } from 'jspdf';

  interface BoundingBox {
    ymin: number;
    xmin: number;
    ymax: number;
    xmax: number;
  }

  interface AuditResult {
    id: string;
    category: 'Alignment' | 'Contrast' | 'Typography' | 'Spacing';
    description: string;
    severity: 'low' | 'medium' | 'high';
    boundingBox: BoundingBox;
    suggestedFix: string;
    proposedCode: string;
  }

  interface ChatMessage {
    role: 'user' | 'assistant';
    content: string;
  }

  let fileInput: HTMLInputElement | undefined = $state(undefined);
  let isDragging = $state(false);
  let isLoading = $state(false);
  let isExporting = $state(false);
  let hasAudited = $state(false);
  let errorMessage = $state('');
  
  let imageSrc = $state<string | null>(null);
  let auditResults = $state<AuditResult[]>([]);
  let selectedIssue = $state<AuditResult | null>(null);

  let chatHistory = $state<ChatMessage[]>([]);
  let chatInput = $state('');
  let isChatLoading = $state(false);
  
  // Modal State
  let activeModal = $state<'privacy' | 'terms' | null>(null);

  function handleFileChange(event: Event) {
    const target = event.target as HTMLInputElement;
    if (target.files && target.files[0]) processFile(target.files[0]);
  }

  function handleDragOver(event: DragEvent) {
    event.preventDefault();
    isDragging = true;
  }

  function handleDragLeave() {
    isDragging = false;
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    isDragging = false;
    if (event.dataTransfer?.files && event.dataTransfer.files[0]) {
      processFile(event.dataTransfer.files[0]);
    }
  }

  function processFile(file: File) {
    errorMessage = '';
    selectedIssue = null;
    auditResults = [];
    hasAudited = false;
    chatHistory = [];
    
    const reader = new FileReader();
    reader.onload = (e) => {
      imageSrc = e.target?.result as string;
      uploadAndAudit(file);
    };
    reader.readAsDataURL(file);
  }

  async function uploadAndAudit(file: File) {
    isLoading = true;
    const formData = new FormData();
    formData.append('image', file);

    try {
      const response = await fetch('/api/audit', { method: 'POST', body: formData });
      const data = await response.json();

      if (!response.ok) throw new Error(data.error || 'Failed to audit image');

      if (data.auditResults) {
        auditResults = data.auditResults;
        hasAudited = true;
      } else {
        throw new Error('Invalid response layout received from server.');
      }
    } catch (err: unknown) {
      errorMessage = err instanceof Error ? err.message : 'An error occurred while analyzing the interface.';
    } finally {
      isLoading = false;
    }
  }

  function selectIssue(issue: AuditResult) {
    selectedIssue = issue;
    chatHistory = [];
    chatInput = '';
  }

  function copyToClipboard(text: string) {
    navigator.clipboard.writeText(text);
  }

  function resetWorkspace() {
    imageSrc = null;
    auditResults = [];
    selectedIssue = null;
    errorMessage = '';
    hasAudited = false;
    chatHistory = [];
  }

  function closeModal() {
    activeModal = null;
  }

  async function sendChatMessage() {
    if (!chatInput.trim() || !selectedIssue) return;

    const userMessage = chatInput.trim();
    chatHistory = [...chatHistory, { role: 'user', content: userMessage }];
    chatInput = '';
    isChatLoading = true;

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          issueContext: selectedIssue,
          message: userMessage,
          history: chatHistory.slice(0, -1)
        })
      });

      const data = await response.json();
      if (response.ok && data.reply) {
        chatHistory = [...chatHistory, { role: 'assistant', content: data.reply }];
      } else {
        throw new Error(data.error || 'Failed to get reply');
      }
    } catch (err) {
      console.error(err);
      chatHistory = [...chatHistory, { role: 'assistant', content: '⚠️ Sorry, I encountered an error processing that request.' }];
    } finally {
      isChatLoading = false;
    }
  }

  async function generateReport() {
    if (!imageSrc || auditResults.length === 0) return;
    isExporting = true;

    try {
      const captureArea = document.getElementById('audit-canvas-capture');
      if (!captureArea) throw new Error('Canvas area not found');

      const canvas = await html2canvas(captureArea, { scale: 2, backgroundColor: '#0d111a' });
      const imgData = canvas.toDataURL('image/png');

      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const margin = 15;
      const effectiveWidth = pdfWidth - (margin * 2);

      pdf.setFontSize(22);
      pdf.setTextColor(40, 40, 40);
      pdf.text('UI/UX AI Audit Report', margin, 25);
      
      pdf.setFontSize(10);
      pdf.setTextColor(100, 100, 100);
      pdf.text(`Generated on: ${new Date().toLocaleDateString()}`, margin, 32);

      const imgHeight = (canvas.height * effectiveWidth) / canvas.width;
      pdf.addImage(imgData, 'PNG', margin, 40, effectiveWidth, imgHeight);

      pdf.addPage();
      pdf.setFontSize(18);
      pdf.setTextColor(40, 40, 40);
      pdf.text('Technical Issue Breakdown', margin, 25);

      let yOffset = 40;

      auditResults.forEach((issue, index) => {
        if (yOffset > 260) {
          pdf.addPage();
          yOffset = 25;
        }

        pdf.setFontSize(12);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(0, 0, 0);
        pdf.text(`${index + 1}. [${issue.severity.toUpperCase()}] ${issue.category}`, margin, yOffset);

        yOffset += 7;
        pdf.setFontSize(10);
        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(60, 60, 60);
        const descLines = pdf.splitTextToSize(`Defect: ${issue.description}`, effectiveWidth);
        pdf.text(descLines, margin, yOffset);
        yOffset += (descLines.length * 5) + 3;

        pdf.setTextColor(37, 99, 235); 
        const fixLines = pdf.splitTextToSize(`Proposed Fix: ${issue.suggestedFix}`, effectiveWidth);
        pdf.text(fixLines, margin, yOffset);
        yOffset += (fixLines.length * 5) + 12; 
      });

      pdf.save('UI-Audit-Report.pdf');

    } catch (err) {
      console.error('Export failed:', err);
      errorMessage = 'Failed to generate the PDF report.';
    } finally {
      isExporting = false;
    }
  }
</script>

<div class="app-layout">
  <header class="app-header">
    <div class="header-brand">
      <div class="logo-icon">✦</div>
      <div class="brand-text">
        <h1>UI/UX AI Auditor</h1>
        <p>Automated design telemetry and codebase resolution.</p>
      </div>
    </div>
    <div class="header-actions">
      {#if hasAudited && auditResults.length > 0}
        <button onclick={generateReport} disabled={isExporting} class="btn-secondary">
          {isExporting ? 'Generating PDF...' : 'Export PDF'}
        </button>
      {/if}
      {#if imageSrc}
        <button onclick={resetWorkspace} class="btn-primary">New Audit</button>
      {/if}
    </div>
  </header>

  <main class="workspace">
    <div class="canvas-area">
      {#if !imageSrc}
        <div 
          class="dropzone {isDragging ? 'dragging' : ''}"
          ondragover={handleDragOver}
          ondragleave={handleDragLeave}
          ondrop={handleDrop}
          onclick={() => fileInput?.click()}
          role="button"
          tabindex="0"
          onkeydown={(e) => e.key === 'Enter' && fileInput?.click()}
        >
          <input 
            type="file" 
            accept="image/*" 
            bind:this={fileInput} 
            onchange={handleFileChange} 
            style="display: none;" 
          />
          <div class="dropzone-content">
            <span class="icon">✦</span>
            <p>Drag & drop your user interface screenshot here, or click to browse</p>
            <span class="subtext">Supports PNG, JPG, JPEG</span>
          </div>
        </div>
      {/if}

      {#if imageSrc}
        <div class="interactive-canvas">
          <div class="image-wrapper" id="audit-canvas-capture">
            <img src={imageSrc} alt="Audited UI Viewport" class="base-image" />
            
            {#each auditResults as issue (issue.id)}
              <button
                class="bounding-box {issue.severity} {selectedIssue?.id === issue.id ? 'active' : ''}"
                style="
                  top: {issue.boundingBox.ymin}%; 
                  left: {issue.boundingBox.xmin}%; 
                  width: {issue.boundingBox.xmax - issue.boundingBox.xmin}%; 
                  height: {issue.boundingBox.ymax - issue.boundingBox.ymin}%;
                "
                onclick={() => selectIssue(issue)}
                aria-label="Inspect issue: {issue.description}"
              >
                <span class="badge">{issue.category}</span>
              </button>
            {/each}
          </div>

          {#if isLoading}
            <div class="loader-overlay">
              <div class="spinner"></div>
              <p>Analyzing layouts and processing token frames...</p>
            </div>
          {/if}
        </div>
      {/if}

      {#if errorMessage}
        <div class="error-banner">
          <p><strong>Error:</strong> {errorMessage}</p>
        </div>
      {/if}
    </div>

    <div class="inspector-panel">
      <h2>Inspection Details</h2>
      
      {#if selectedIssue}
        <div class="issue-card">
          <div class="issue-header">
            <span class="tag severity-{selectedIssue.severity}">{selectedIssue.severity} severity</span>
            <span class="tag category-tag">{selectedIssue.category}</span>
          </div>
          
          <h3>Description</h3>
          <p class="issue-desc">{selectedIssue.description}</p>
          
          <h3>Suggested Fix</h3>
          <p class="fix-desc">{selectedIssue.suggestedFix}</p>
          
          {#if selectedIssue.proposedCode}
            <div class="code-block-wrapper">
              <div class="code-header">
                <span>Proposed Code Component</span>
                <button onclick={() => copyToClipboard(selectedIssue!.proposedCode)} class="btn-secondary copy-btn">
                  Copy
                </button>
              </div>
              <pre><code>{selectedIssue.proposedCode}</code></pre>
            </div>
          {/if}

          <div class="chat-module">
            <div class="chat-header">Contextual Mentor</div>
            
            <div class="chat-history">
              {#if chatHistory.length === 0}
                <div class="chat-empty">Ask a question about this fix or request a different framework implementation.</div>
              {/if}
              
              {#each chatHistory as msg, i (i)}
                <div class="chat-bubble {msg.role}">
                  <span class="bubble-role">{msg.role === 'user' ? 'You' : 'AI'}</span>
                  <div class="bubble-content">{msg.content}</div>
                </div>
              {/each}
              
              {#if isChatLoading}
                <div class="chat-bubble assistant loading">
                  <div class="typing-indicator"><span></span><span></span><span></span></div>
                </div>
              {/if}
            </div>

            <div class="chat-input-area">
              <input 
                type="text" 
                bind:value={chatInput} 
                onkeydown={(e) => e.key === 'Enter' && sendChatMessage()}
                placeholder="E.g., How do I do this with Tailwind grid?"
                disabled={isChatLoading}
              />
              <button onclick={sendChatMessage} disabled={isChatLoading || !chatInput.trim()} class="btn-primary">
                Send
              </button>
            </div>
          </div>
        </div>
      {:else}
        <div class="empty-inspector">
          {#if isLoading}
            <p>Gathering design telemetry metrics...</p>
          {:else if hasAudited && auditResults.length === 0}
            <div class="success-state">
              <div class="success-icon">✨</div>
              <h3>Zero Critical Flaws</h3>
              <p>This layout passes the objective structural and contrast audit. No severe issues were detected.</p>
            </div>
          {:else if auditResults.length > 0}
            <p>Select any highlighted section on the left viewport canvas to inspect layout defects and retrieve ready-to-use production code.</p>
          {:else}
            <p>Upload a screenshot asset to initialize the design structural analyzer.</p>
          {/if}
        </div>
      {/if}
    </div>
  </main>

  <footer class="app-footer">
    <div class="footer-content">
      <p>&copy; {new Date().getFullYear()} UI/UX AI Auditor. Crafted for precision interface engineering.</p>
      <div class="footer-links">
        <button class="footer-link" onclick={() => activeModal = 'privacy'}>Privacy</button>
        <span class="divider">•</span>
        <button class="footer-link" onclick={() => activeModal = 'terms'}>Terms</button>
        <span class="divider">•</span>
        <a href="https://github.com/mouhamedsalhy96-a11y" target="_blank" rel="noreferrer" class="footer-link">GitHub</a>
      </div>
    </div>
  </footer>

  {#if activeModal}
    <div class="modal-overlay" onclick={closeModal}>
      <div class="modal-content" onclick={(e) => e.stopPropagation()}>
        <div class="modal-header">
          <h2>{activeModal === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}</h2>
          <button onclick={closeModal} class="close-btn" aria-label="Close modal">&times;</button>
        </div>
        <div class="modal-body">
          {#if activeModal === 'privacy'}
            <p>Your privacy is strictly maintained. This application processes screenshots locally and transmits them securely to the OpenAI Vision API solely for design auditing purposes. We do not persistently store, log, or distribute your layout images on our servers.</p>
          {:else}
            <p>By using the UI/UX AI Auditor, you agree to utilize the generated code and insights responsibly. This tool is provided "as is" without formal warranties. The generated codebase suggestions should be reviewed by a human engineer before being pushed to a production environment.</p>
          {/if}
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  :global(body) { margin: 0; font-family: system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #0b0f19; color: #f3f4f6; }
  
  .app-layout { display: flex; flex-direction: column; height: 100vh; overflow: hidden; }

  .app-header { display: flex; justify-content: space-between; align-items: center; padding: 1rem 2rem; background-color: rgba(15, 20, 34, 0.85); backdrop-filter: blur(8px); border-bottom: 1px solid #1f2937; flex-shrink: 0; z-index: 10; }
  .header-brand { display: flex; align-items: center; gap: 1rem; }
  .logo-icon { display: flex; align-items: center; justify-content: center; width: 42px; height: 42px; background: linear-gradient(135deg, #1e293b, #0f172a); box-shadow: 0 0 15px rgba(59, 130, 246, 0.2); border: 1px solid #3b82f6; color: #3b82f6; border-radius: 0.5rem; font-size: 1.5rem; }
  .brand-text h1 { margin: 0; font-size: 1.25rem; font-weight: 700; color: #ffffff; letter-spacing: 0.02em; }
  .brand-text p { margin: 0; font-size: 0.8rem; color: #94a3b8; }
  .header-actions { display: flex; gap: 1rem; }

  .app-footer { background-color: #0f1422; border-top: 1px solid #1f2937; padding: 1rem 2rem; flex-shrink: 0; z-index: 10; }
  .footer-content { display: flex; justify-content: space-between; align-items: center; font-size: 0.8rem; color: #64748b; }
  .footer-content p { margin: 0; }
  .footer-links { display: flex; gap: 0.75rem; align-items: center; }
  .footer-link { background: none; border: none; padding: 0; color: #94a3b8; font-size: 0.8rem; cursor: pointer; text-decoration: none; transition: color 0.2s; font-family: inherit; }
  .footer-link:hover { color: #ffffff; text-decoration: underline; }
  .divider { color: #334155; }

  .btn-primary { background-color: #3b82f6; color: white; border: none; border-radius: 0.375rem; cursor: pointer; font-weight: 600; padding: 0.5rem 1rem; transition: background-color 0.2s; }
  .btn-primary:hover:not(:disabled) { background-color: #2563eb; }
  .btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
  .btn-secondary { background-color: transparent; border: 1px solid #374151; color: #e2e8f0; border-radius: 0.375rem; cursor: pointer; font-weight: 600; padding: 0.5rem 1rem; transition: background-color 0.2s; }
  .btn-secondary:hover:not(:disabled) { background-color: #1e293b; color: #ffffff; }
  .btn-secondary:disabled { opacity: 0.5; cursor: not-allowed; }

  .workspace { display: flex; gap: 1.5rem; flex: 1; min-height: 0; padding: 1.5rem 2rem; }
  .canvas-area { flex: 3; display: flex; flex-direction: column; background-color: #111827; border: 1px solid #1f2937; border-radius: 0.75rem; position: relative; overflow: hidden; }

  .dropzone { flex: 1; display: flex; align-items: center; justify-content: center; border: 2px dashed #374151; margin: 1.5rem; border-radius: 0.5rem; cursor: pointer; transition: all 0.2s; }
  .dropzone:hover, .dropzone.dragging { background-color: #1f2937; border-color: #3b82f6; }
  .dropzone-content { text-align: center; color: #9ca3af; padding: 2rem; }
  .dropzone-content .icon { font-size: 2.5rem; color: #3b82f6; display: block; margin-bottom: 1rem; }
  .dropzone-content p { margin: 0 0 0.5rem 0; color: #e5e7eb; }

  .interactive-canvas { position: relative; flex: 1; display: flex; align-items: center; justify-content: center; overflow: auto; padding: 1.5rem; background-color: #0d111a; }
  .image-wrapper { position: relative; display: inline-block; max-width: 100%; max-height: 100%; }
  .base-image { max-width: 100%; max-height: 65vh; object-fit: contain; display: block; border-radius: 0.375rem; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.5); }

  .bounding-box { position: absolute; background: transparent; border: 2px solid; cursor: pointer; padding: 0; margin: 0; display: flex; align-items: flex-start; justify-content: flex-start; transition: background-color 0.15s; }
  .bounding-box:hover { background-color: rgba(255, 255, 255, 0.05); }
  .bounding-box.low { border-color: #10b981; }
  .bounding-box.medium { border-color: #f59e0b; }
  .bounding-box.high { border-color: #ef4444; }
  .bounding-box.active { background-color: rgba(59, 130, 246, 0.15); box-shadow: 0 0 12px rgba(59, 130, 246, 0.5); }
  
  .badge { font-size: 0.7rem; color: #ffffff; padding: 0.1rem 0.3rem; border-bottom-right-radius: 0.25rem; font-weight: 600; text-transform: uppercase; pointer-events: none; }
  .bounding-box.low .badge { background-color: #10b981; }
  .bounding-box.medium .badge { background-color: #f59e0b; }
  .bounding-box.high .badge { background-color: #ef4444; }

  .loader-overlay { position: absolute; inset: 0; background-color: rgba(11, 15, 25, 0.85); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1rem; z-index: 10; }
  .spinner { width: 2.5rem; height: 2.5rem; border: 3px solid #1f2937; border-top-color: #3b82f6; border-radius: 50%; animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }

  .error-banner { background-color: #7f1d1d; border-top: 1px solid #f87171; color: #fca5a5; padding: 1rem; text-align: left; }

  .inspector-panel { flex: 1; background-color: #111827; border: 1px solid #1f2937; border-radius: 0.75rem; display: flex; flex-direction: column; min-width: 400px; max-width: 500px; overflow-y: auto; }
  .inspector-panel h2 { margin: 0; padding: 1.5rem; font-size: 1.15rem; border-bottom: 1px solid #1f2937; color: #f8fafc; }
  .empty-inspector { padding: 2rem; text-align: center; color: #64748b; }

  .issue-card { display: flex; flex-direction: column; flex: 1; padding: 1.5rem; }
  .issue-header { display: flex; gap: 0.5rem; margin-bottom: 1rem; }
  .tag { font-size: 0.75rem; font-weight: 600; padding: 0.25rem 0.5rem; border-radius: 0.25rem; text-transform: uppercase; }
  .severity-low { background-color: rgba(16, 185, 129, 0.1); color: #34d399; }
  .severity-medium { background-color: rgba(245, 158, 11, 0.1); color: #fbbf24; }
  .severity-high { background-color: rgba(239, 68, 68, 0.1); color: #f87171; }
  .category-tag { background-color: #1f2937; color: #d1d5db; }

  .issue-card h3 { font-size: 0.85rem; color: #9ca3af; text-transform: uppercase; letter-spacing: 0.05em; margin: 1rem 0 0.25rem 0; }
  .issue-desc, .fix-desc { margin: 0; font-size: 0.95rem; line-height: 1.5; color: #e5e7eb; }

  .code-block-wrapper { margin-top: 1rem; border: 1px solid #1f2937; border-radius: 0.375rem; background-color: #030712; }
  .code-header { display: flex; justify-content: space-between; align-items: center; padding: 0.5rem 0.75rem; background-color: #111827; border-bottom: 1px solid #1f2937; font-size: 0.8rem; color: #9ca3af; }
  .copy-btn { border: 1px solid #374151; padding: 0.25rem 0.5rem; font-size: 0.75rem; }
  pre { margin: 0; padding: 0.75rem; overflow-x: auto; }
  code { font-family: 'Courier New', Courier, monospace; font-size: 0.85rem; color: #38bdf8; white-space: pre-wrap; }

  .chat-module { margin-top: 2rem; border-top: 1px solid #1f2937; display: flex; flex-direction: column; flex: 1; min-height: 250px; }
  .chat-header { font-size: 0.85rem; color: #9ca3af; text-transform: uppercase; letter-spacing: 0.05em; padding-top: 1.5rem; margin-bottom: 1rem; font-weight: 600;}
  
  .chat-history { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 0.75rem; margin-bottom: 1rem; }
  .chat-empty { text-align: center; color: #4b5563; font-size: 0.85rem; font-style: italic; margin: auto 0; }
  
  .chat-bubble { display: flex; flex-direction: column; max-width: 85%; }
  .chat-bubble.user { align-self: flex-end; align-items: flex-end; }
  .chat-bubble.assistant { align-self: flex-start; align-items: flex-start; }
  
  .bubble-role { font-size: 0.7rem; color: #6b7280; margin-bottom: 0.25rem; padding: 0 0.25rem; }
  .bubble-content { padding: 0.6rem 0.85rem; border-radius: 0.5rem; font-size: 0.9rem; line-height: 1.4; }
  .chat-bubble.user .bubble-content { background-color: #3b82f6; color: white; border-bottom-right-radius: 0; }
  .chat-bubble.assistant .bubble-content { background-color: #1f2937; color: #e5e7eb; border-bottom-left-radius: 0; border: 1px solid #374151; white-space: pre-wrap; }

  .chat-input-area { display: flex; gap: 0.5rem; }
  .chat-input-area input { flex: 1; background-color: #030712; border: 1px solid #374151; border-radius: 0.375rem; padding: 0.6rem; color: white; outline: none; transition: border-color 0.2s; }
  .chat-input-area input:focus { border-color: #3b82f6; }
  .chat-input-area button { padding: 0 1.25rem; }

  .typing-indicator span { display: inline-block; width: 4px; height: 4px; background-color: #9ca3af; border-radius: 50%; margin: 0 2px; animation: bounce 1.4s infinite ease-in-out both; }
  .typing-indicator span:nth-child(1) { animation-delay: -0.32s; }
  .typing-indicator span:nth-child(2) { animation-delay: -0.16s; }
  @keyframes bounce { 0%, 80%, 100% { transform: scale(0); } 40% { transform: scale(1); } }

  .success-state { display: flex; flex-direction: column; align-items: center; gap: 0.75rem; }
  .success-icon { font-size: 2.5rem; margin-bottom: 0.5rem; animation: pulse 2s infinite; }
  @keyframes pulse { 0% { transform: scale(1); } 50% { transform: scale(1.1); } 100% { transform: scale(1); } }
  .success-state h3 { margin: 0; color: #34d399; font-size: 1.1rem; }
  .success-state p { margin: 0; color: #9ca3af; text-align: center; }

  /* Modal Styling */
  .modal-overlay { position: fixed; inset: 0; background-color: rgba(3, 7, 18, 0.8); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; z-index: 50; padding: 1rem; }
  .modal-content { background-color: #111827; border: 1px solid #374151; border-radius: 0.75rem; width: 100%; max-width: 500px; box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5); overflow: hidden; animation: slideUp 0.2s ease-out forwards; }
  @keyframes slideUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
  .modal-header { display: flex; justify-content: space-between; align-items: center; padding: 1.25rem 1.5rem; border-bottom: 1px solid #1f2937; background-color: #1f2937; }
  .modal-header h2 { margin: 0; font-size: 1.15rem; color: #f8fafc; }
  .close-btn { background: none; border: none; color: #9ca3af; font-size: 1.5rem; cursor: pointer; transition: color 0.2s; padding: 0; line-height: 1; }
  .close-btn:hover { color: #ffffff; }
  .modal-body { padding: 1.5rem; color: #d1d5db; line-height: 1.6; font-size: 0.95rem; }
</style>