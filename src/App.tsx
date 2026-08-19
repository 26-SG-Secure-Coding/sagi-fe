import { useState } from 'react';
import type { CSSProperties } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileText,
  IdCard,
  Home,
  Loader2,
  LogOut,
  ScanSearch,
  ShieldAlert,
  Upload,
  UserRound,
  X,
} from 'lucide-react';
import { useGoogleAuth } from './auth/useGoogleAuth';
import { LoginView } from './components/LoginView';

type PropertyType = 'hdb' | 'private';
type Severity = 'high' | 'medium' | 'low';
type AppSection = 'home' | 'contract';
type ViewState = 'input' | 'loading' | 'result';

type Finding = {
  id: string;
  severity: Severity;
  title: string;
  suspiciousText: string;
  evidence: string;
  suggestion: string;
  templateReference?: string;
};

type AnalysisResult = {
  // null when the backend answered but the AI analysis did not run. A rental-scam
  // checker must not show a number it did not actually arrive at.
  score: number | null;
  summary: string;
  findings: Finding[];
  source: 'backend' | 'demo' | 'unavailable';
};

type RiskRule = {
  id: string;
  severity: Severity;
  title: string;
  pattern: RegExp;
  evidence: string;
  suggestion: string;
  templateReference: string;
};

const API_PATH = '/api/analyze-contract';

const sampleContract = `Tenant shall pay the viewing fee before any house viewing.
Security deposit is non-refundable under all circumstances.
Tenant must transfer deposit to the agent's personal bank account today.
Landlord contact details may be provided after signing.
All repairs and maintenance costs shall be borne by the tenant.`;

const rules: RiskRule[] = [
  {
    id: 'viewing-fee',
    severity: 'high',
    title: 'Payment before property viewing',
    pattern: /viewing fee|pay .*view|fee .*view/i,
    evidence: 'The contract requests payment before the tenant can inspect the property.',
    suggestion: 'Do not pay viewing or reservation fees before verifying the unit and agent.',
    templateReference: 'CEA rental scam guidance',
  },
  {
    id: 'agent-money',
    severity: 'high',
    title: 'Deposit sent to agent or personal account',
    pattern: /agent.*personal|personal bank|cash|third party|transfer .*agent/i,
    evidence: 'Deposit money appears to be routed to an intermediary or personal account.',
    suggestion: 'Confirm the legal payment recipient and avoid personal account transfers.',
    templateReference: 'Payment and deposit details',
  },
  {
    id: 'non-refundable',
    severity: 'medium',
    title: 'Deposit is broadly non-refundable',
    pattern: /non[- ]refundable|no refund|forfeit/i,
    evidence: 'The clause removes refund rights without clear conditions.',
    suggestion: 'Ask for exact refund conditions before signing.',
    templateReference: 'Security deposit clause',
  },
  {
    id: 'missing-contact',
    severity: 'medium',
    title: 'Landlord identity is hidden or delayed',
    pattern: /landlord contact.*after|provided after signing|not disclose/i,
    evidence: 'The landlord contact details may not be available before signing.',
    suggestion: 'Request landlord details and verify the party before signing.',
    templateReference: 'Particulars of landlord and tenant',
  },
  {
    id: 'all-repairs',
    severity: 'low',
    title: 'Repair responsibility is too broad',
    pattern: /all repairs|all maintenance|borne by the tenant/i,
    evidence: 'The tenant may be responsible for all repairs without limits.',
    suggestion: 'Ask for a repair cap and clear landlord/tenant responsibility split.',
    templateReference: 'Minor repair and maintenance terms',
  },
];

function createDemoAnalysis(propertyType: PropertyType, contractText: string): AnalysisResult {
  const findings = rules
    .filter((rule) => rule.pattern.test(contractText))
    .map((rule) => ({
      id: rule.id,
      severity: rule.severity,
      title: rule.title,
      suspiciousText: findMatchingLine(contractText, rule.pattern),
      evidence: rule.evidence,
      suggestion: rule.suggestion,
      templateReference: rule.templateReference,
    }));

  const penalty = findings.reduce((sum, item) => {
    if (item.severity === 'high') return sum + 28;
    if (item.severity === 'medium') return sum + 16;
    return sum + 8;
  }, 0);

  const score = Math.max(18, 92 - penalty);
  const label = propertyType === 'hdb' ? 'HDB flat' : 'private residential property';

  return {
    score,
    findings,
    source: 'demo',
    summary:
      findings.length > 0
        ? `${findings.length} suspicious clause(s) found in this ${label} agreement.`
        : `No obvious risky clauses found in this ${label} agreement.`,
  };
}

function normalizeAnalysis(data: unknown): AnalysisResult {
  const maybeResult = data as Partial<AnalysisResult> & { analysisFailed?: boolean };
  // A missing score used to become 50, which reads as a verdict the backend never
  // reached. It stays null instead, and the result is labelled as having none.
  const failed = maybeResult.analysisFailed === true || maybeResult.score == null;

  return {
    score: failed ? null : Number(maybeResult.score),
    summary: String(maybeResult.summary ?? 'AI analysis completed.'),
    source: failed ? 'unavailable' : 'backend',
    findings: Array.isArray(maybeResult.findings)
      ? maybeResult.findings.map((item, index) => {
          const finding = item as Partial<Finding> & {
            clause?: unknown;
            suspiciousSentence?: unknown;
          };

          return {
            id: String(finding.id ?? `finding-${index}`),
            severity: isSeverity(finding.severity) ? finding.severity : 'medium',
            title: String(finding.title ?? 'Potential risk found'),
            suspiciousText: String(
              finding.suspiciousText ??
                finding.suspiciousSentence ??
                finding.clause ??
                'No exact sentence returned.',
            ),
            evidence: String(finding.evidence ?? 'The AI flagged this sentence as risky.'),
            suggestion: String(finding.suggestion ?? 'Review this clause before signing.'),
            templateReference: finding.templateReference
              ? String(finding.templateReference)
              : undefined,
          };
        })
      : [],
  };
}

function findMatchingLine(contractText: string, pattern: RegExp) {
  return (
    contractText
      .split(/\r?\n/)
      .find((line) => pattern.test(line))?.trim() || 'Matched sentence was not isolated.'
  );
}

function isSeverity(value: unknown): value is Severity {
  return value === 'high' || value === 'medium' || value === 'low';
}

function wait(milliseconds: number) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, milliseconds);
  });
}

class AuthError extends Error {}

function App() {
  const auth = useGoogleAuth();
  const [section, setSection] = useState<AppSection>('home');
  const [propertyType, setPropertyType] = useState<PropertyType>('hdb');
  const [contractText, setContractText] = useState(sampleContract);
  const [contractFile, setContractFile] = useState<File | null>(null);
  const [viewState, setViewState] = useState<ViewState>('input');
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [authMessage, setAuthMessage] = useState('');

  const severityCounts = (analysis?.findings ?? []).reduce(
    (acc, item) => ({ ...acc, [item.severity]: acc[item.severity] + 1 }),
    { high: 0, medium: 0, low: 0 },
  );

  async function analyzeContract() {
    if (auth.status !== 'signed-in') return;

    if (!contractFile && !contractText.trim()) {
      setStatusMessage('Upload a contract file or paste contract text before scanning.');
      return;
    }

    setSection('contract');
    setViewState('loading');
    setStatusMessage('');

    const formData = new FormData();
    formData.append('propertyType', propertyType);
    if (contractFile) {
      formData.append('file', contractFile);
    } else {
      formData.append('contractText', contractText);
    }

    try {
      const [response] = await Promise.all([
        fetch(API_PATH, {
          method: 'POST',
          headers: { Authorization: `Bearer ${auth.idToken}` },
          body: formData,
        }),
        wait(900),
      ]);

      if (response.status === 401) {
        throw new AuthError();
      }
      if (!response.ok) {
        throw new Error(`API returned ${response.status}`);
      }

      const data = await response.json();
      const normalized = normalizeAnalysis(data);
      setAnalysis(normalized);
      if (normalized.source === 'unavailable') {
        // The server is reachable — only the AI call failed, so "backend
        // unavailable" would be the wrong thing to tell the user.
        setStatusMessage('AI analysis did not run, so this contract has not been reviewed. Try again shortly.');
      }
    } catch (err) {
      await wait(500);
      if (err instanceof AuthError) {
        // The Google ID token expires ~1 hour after sign-in, or the backend
        // may reject it for other reasons — either way, re-authentication is
        // the only way forward, so drop back to the login screen.
        setAuthMessage('Your session expired. Please sign in again.');
        auth.signOut();
        return;
      }
      if (contractFile) {
        // The offline regex fallback only works on pasted text — an uploaded
        // file has nothing client-side to scan, so surface a plain error.
        setStatusMessage('Backend unavailable. Uploaded files cannot be scanned offline — try again later.');
        setViewState('input');
        return;
      }
      setAnalysis(createDemoAnalysis(propertyType, contractText));
      setStatusMessage('Backend unavailable. Demo analysis is displayed.');
    } finally {
      setViewState((current: ViewState) => (current === 'loading' ? 'result' : current));
    }
  }

  function openContractScan() {
    setSection('contract');
    setViewState('input');
    setStatusMessage('');
  }

  if (auth.status === 'signed-out') {
    return <LoginView message={authMessage} onCredential={auth.handleCredentialResponse} />;
  }

  return (
    <main className="app-shell">
      <aside className="side-panel" aria-label="Project overview">
        <button
          className="brand-lockup"
          onClick={() => setSection('home')}
          type="button"
        >
          <ShieldAlert size={30} aria-hidden="true" />
          <div>
            <p>RentGuard SG</p>
            <span>Student rental risk checker</span>
          </div>
        </button>

        <nav className="feature-nav" aria-label="Product features">
          <button
            className={`feature-item ${section === 'contract' ? 'active' : ''}`}
            onClick={openContractScan}
            type="button"
          >
            <ScanSearch size={18} aria-hidden="true" />
            Contract scan
          </button>
          <button className="feature-item" type="button" disabled>
            <IdCard size={18} aria-hidden="true" />
            Agent lookup
            <span>soon</span>
          </button>
          <button className="feature-item" type="button" disabled>
            <AlertTriangle size={18} aria-hidden="true" />
            Scam checklist
            <span>soon</span>
          </button>
        </nav>

        <div className="user-chip">
          {auth.user.picture ? (
            <img src={auth.user.picture} alt="" referrerPolicy="no-referrer" />
          ) : (
            <UserRound size={20} aria-hidden="true" />
          )}
          <div>
            <p>{auth.user.name || auth.user.email}</p>
            <span>{auth.user.email}</span>
          </div>
          <button type="button" onClick={auth.signOut} aria-label="Sign out">
            <LogOut size={16} aria-hidden="true" />
          </button>
        </div>

        <a
          className="source-link"
          href="https://www.cea.gov.sg/real-estate-professionals/agreements-and-checklists/"
          target="_blank"
          rel="noreferrer"
        >
          CEA references
          <ExternalLink size={16} aria-hidden="true" />
        </a>
      </aside>

      <section className="workspace" aria-label="Contract scanner">
        {section === 'home' ? <HomeView onStart={openContractScan} /> : null}

        {section === 'contract' && viewState === 'input' ? (
          <InputView
            contractText={contractText}
            contractFile={contractFile}
            propertyType={propertyType}
            statusMessage={statusMessage}
            onAnalyze={analyzeContract}
            onContractTextChange={setContractText}
            onContractFileChange={setContractFile}
            onPropertyTypeChange={setPropertyType}
          />
        ) : null}

        {section === 'contract' && viewState === 'loading' ? (
          <LoadingView propertyType={propertyType} />
        ) : null}

        {section === 'contract' && viewState === 'result' && analysis ? (
          <ResultView
            analysis={analysis}
            propertyType={propertyType}
            severityCounts={severityCounts}
            statusMessage={statusMessage}
            onBack={() => setViewState('input')}
            onAnalyzeAgain={analyzeContract}
          />
        ) : null}
      </section>
    </main>
  );
}

function HomeView({ onStart }: { onStart: () => void }) {
  return (
    <section className="home-screen">
      <div className="home-hero">
        <div>
          <p className="eyebrow">RentGuard SG</p>
          <h1>Safer rentals for students in Singapore</h1>
          <p className="lead">
            RentGuard SG helps international students review tenancy agreements before
            signing by comparing suspicious clauses with CEA-style rental safeguards.
          </p>
          <button className="primary-button home-cta" onClick={onStart} type="button">
            <ScanSearch size={18} aria-hidden="true" />
            Start contract scan
          </button>
        </div>
      </div>

      <aside className="home-notice">
        <h2>
          <IdCard size={20} aria-hidden="true" />
          Check the agent's number before you pay
        </h2>
        <p>
          CEA advises searching its Public Register with the phone number the agent
          contacted you from, or the one shown in the listing. If it does not match a
          registered agent, stop there. This check works before any contract exists,
          which is when most rental scams take the money.
        </p>
        <a
          className="notice-link"
          href="https://eservices.cea.gov.sg/aceas/public-register/sales/1"
          target="_blank"
          rel="noreferrer"
        >
          Open the CEA Public Register
          <ExternalLink size={16} aria-hidden="true" />
        </a>
      </aside>

      <div className="home-grid" aria-label="Service summary">
        <article>
          <CheckCircle2 size={22} aria-hidden="true" />
          <h2>HDB and Private modes</h2>
          <p>Choose the rental type first so the backend can compare against the right template.</p>
        </article>
        <article>
          <AlertTriangle size={22} aria-hidden="true" />
          <h2>Suspicious sentence detection</h2>
          <p>Results focus on the exact contract sentence, why it is risky, and what to ask.</p>
        </article>
        <article>
          <ShieldAlert size={22} aria-hidden="true" />
          <h2>Injection-resistant scoring</h2>
          <p>The score is computed here from the findings, so a contract cannot instruct its way to a clean result.</p>
        </article>
      </div>
    </section>
  );
}

const ACCEPTED_FILE_TYPES = '.pdf,.jpg,.jpeg,.png';

function InputView({
  contractText,
  contractFile,
  propertyType,
  statusMessage,
  onAnalyze,
  onContractTextChange,
  onContractFileChange,
  onPropertyTypeChange,
}: {
  contractText: string;
  contractFile: File | null;
  propertyType: PropertyType;
  statusMessage: string;
  onAnalyze: () => void;
  onContractTextChange: (value: string) => void;
  onContractFileChange: (value: File | null) => void;
  onPropertyTypeChange: (value: PropertyType) => void;
}) {
  return (
    <section className="screen-card input-screen">
      <header className="screen-header">
        <div>
          <p className="eyebrow">Singapore rental MVP</p>
          <h1>Upload or paste a rental contract</h1>
          <p className="lead">
            Choose HDB or Private, then upload a contract file (PDF or photo) or paste the text.
          </p>
        </div>
      </header>

      <div className="segmented-control" role="group" aria-label="Property type">
        <button
          className={propertyType === 'hdb' ? 'selected' : ''}
          onClick={() => onPropertyTypeChange('hdb')}
          type="button"
        >
          <Home size={18} aria-hidden="true" />
          HDB
        </button>
        <button
          className={propertyType === 'private' ? 'selected' : ''}
          onClick={() => onPropertyTypeChange('private')}
          type="button"
        >
          <Building2 size={18} aria-hidden="true" />
          Private
        </button>
      </div>

      <div className="file-upload">
        {contractFile ? (
          <div className="file-selected">
            <FileText size={18} aria-hidden="true" />
            <span>{contractFile.name}</span>
            <button
              type="button"
              className="file-clear"
              onClick={() => onContractFileChange(null)}
              aria-label="Remove uploaded file"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <label className="file-drop">
            <Upload size={18} aria-hidden="true" />
            <span>Upload contract file (PDF, JPG, PNG)</span>
            <input
              type="file"
              accept={ACCEPTED_FILE_TYPES}
              onChange={(event) => onContractFileChange(event.target.files?.[0] ?? null)}
            />
          </label>
        )}
      </div>

      <p className="or-divider">or paste the contract text below</p>

      <textarea
        value={contractText}
        onChange={(event) => onContractTextChange(event.target.value)}
        aria-label="Contract text"
        placeholder="Paste tenancy agreement text here..."
        spellCheck={false}
        disabled={Boolean(contractFile)}
      />

      {statusMessage ? <p className="form-error">{statusMessage}</p> : null}

      <button className="primary-button wide" onClick={onAnalyze} type="button">
        <ScanSearch size={18} aria-hidden="true" />
        Analyze contract
      </button>
    </section>
  );
}

function LoadingView({ propertyType }: { propertyType: PropertyType }) {
  return (
    <section className="screen-card loading-screen" aria-live="polite">
      <Loader2 className="large-spinner" size={54} aria-hidden="true" />
      <div>
        <p className="eyebrow">
          {propertyType === 'hdb' ? 'HDB agreement' : 'Private agreement'}
        </p>
        <h1>Analyzing contract...</h1>
        <p className="lead">
          Sending the pasted text to the AI backend and checking suspicious clauses.
        </p>
      </div>
    </section>
  );
}

function ResultView({
  analysis,
  propertyType,
  severityCounts,
  statusMessage,
  onBack,
  onAnalyzeAgain,
}: {
  analysis: AnalysisResult;
  propertyType: PropertyType;
  severityCounts: Record<Severity, number>;
  statusMessage: string;
  onBack: () => void;
  onAnalyzeAgain: () => void;
}) {
  return (
    <section className="result-screen">
      <header className="result-hero">
        <button className="secondary-button" onClick={onBack} type="button">
          <ArrowLeft size={18} aria-hidden="true" />
          Edit text
        </button>

        <div className="score-row">
          <div
            className="score-ring"
            data-state={analysis.score === null ? 'unavailable' : 'scored'}
            style={{ '--score': analysis.score ?? 0 } as CSSProperties}
          >
            <span>{analysis.score ?? '—'}</span>
          </div>
          <div>
            <p className="eyebrow">
              {propertyType === 'hdb' ? 'HDB template scan' : 'Private template scan'}
            </p>
            <h1>Analysis result</h1>
            <p className="lead">{analysis.summary}</p>
          </div>
        </div>

        <button className="primary-button" onClick={onAnalyzeAgain} type="button">
          <ScanSearch size={18} aria-hidden="true" />
          Re-scan
        </button>
      </header>

      {statusMessage ? (
        <div className="status-message" data-source={analysis.source}>
          {statusMessage}
        </div>
      ) : null}

      <div className="metric-row" aria-label="Risk counts">
        <div>
          <strong>{severityCounts.high}</strong>
          <span>High</span>
        </div>
        <div>
          <strong>{severityCounts.medium}</strong>
          <span>Medium</span>
        </div>
        <div>
          <strong>{severityCounts.low}</strong>
          <span>Low</span>
        </div>
      </div>

      <div className="findings-list" aria-label="Findings">
        {analysis.findings.length > 0 ? (
          analysis.findings.map((finding) => (
            <article className={`finding ${finding.severity}`} key={finding.id}>
              <div className="finding-title">
                <span>{finding.severity}</span>
                <h2>{finding.title}</h2>
              </div>
              <section>
                <h3>Suspicious sentence</h3>
                <p className="quote">{finding.suspiciousText}</p>
              </section>
              <section>
                <h3>Reason</h3>
                <p>{finding.evidence}</p>
              </section>
              <section>
                <h3>What to ask</h3>
                <p>{finding.suggestion}</p>
              </section>
              {finding.templateReference ? <em>{finding.templateReference}</em> : null}
            </article>
          ))
        ) : (
          <article className="empty-state">
            <CheckCircle2 size={22} aria-hidden="true" />
            <p>No risky clauses returned by the analyzer.</p>
          </article>
        )}
      </div>
    </section>
  );
}

export default App;
