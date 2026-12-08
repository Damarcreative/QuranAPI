const PRIVACY_SOURCE = {
    repository: 'Damarcreative/Quran-App',
    branch: 'main',
    directory: ''
};

const elements = {
    language: document.getElementById('privacy-language'),
    version: document.getElementById('privacy-version'),
    sourceLink: document.getElementById('privacy-source-link'),
    status: document.getElementById('privacy-status'),
    content: document.getElementById('privacy-content')
};

const safeMarkdownTags = new Set([
    'a', 'blockquote', 'br', 'code', 'del', 'details', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'hr', 'i', 'li', 'ol', 'p', 'pre', 's', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody',
    'td', 'th', 'thead', 'tr', 'ul'
]);
const [owner, repository] = PRIVACY_SOURCE.repository.split('/');
const isConfigured = owner && repository &&
    !PRIVACY_SOURCE.repository.includes('YOUR_GITHUB_') &&
    !PRIVACY_SOURCE.repository.includes('YOUR_PRIVACY_REPOSITORY');
const apiBase = isConfigured
    ? `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}`
    : '';
let availableFiles = [];
let currentCommits = [];
let activeRequest = 0;

function setStatus(message) {
    elements.status.textContent = message;
    elements.status.hidden = !message;
}

function apiHeaders(accept = 'application/vnd.github+json') {
    return {
        Accept: accept,
        'X-GitHub-Api-Version': '2022-11-28'
    };
}

async function fetchJson(url) {
    const response = await fetch(url, { headers: apiHeaders() });
    if (!response.ok) {
        throw new Error(`GitHub request failed (${response.status}). Check the repository, branch, and file path.`);
    }
    return response.json();
}

function getLanguage(fileName) {
    const match = fileName.match(/^PRIVACY(?:\.([a-z]{2}(?:-[a-z0-9]+)*))?\.md$/i);
    return (match && match[1]) || 'en';
}

function languageLabel(fileName) {
    const language = getLanguage(fileName);
    try {
        const label = new Intl.DisplayNames([navigator.language], { type: 'language' }).of(language);
        return `${label} (${language})`;
    } catch {
        return language.toUpperCase();
    }
}

function commitDate(commit) {
    return commit.commit.author?.date || commit.commit.committer?.date;
}

function formatCommit(commit) {
    const date = commitDate(commit);
    const formattedDate = date
        ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(date))
        : 'Date unknown';
    const message = commit.commit.message.split('\n')[0];
    return `${formattedDate} · ${commit.sha.slice(0, 7)} · ${message}`;
}

function encodePath(path) {
    return path.split('/').map(encodeURIComponent).join('/');
}

function githubBlobUrl(filePath, sha) {
    return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/blob/${sha}/${encodePath(filePath)}`;
}

function appendSafeMarkdownNode(sourceNode, target, linkBase) {
    if (sourceNode.nodeType === Node.TEXT_NODE) {
        target.append(document.createTextNode(sourceNode.nodeValue));
        return;
    }
    if (sourceNode.nodeType !== Node.ELEMENT_NODE) return;

    const tag = sourceNode.tagName.toLowerCase();
    if (['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template'].includes(tag)) return;
    if (!safeMarkdownTags.has(tag)) {
        sourceNode.childNodes.forEach(child => appendSafeMarkdownNode(child, target, linkBase));
        return;
    }

    const safeNode = document.createElement(tag);
    const id = sourceNode.getAttribute('id');
    if (id && /^[\w-]+$/.test(id)) safeNode.id = id;

    if (tag === 'a') {
        const href = sourceNode.getAttribute('href');
        if (href) {
            if (href.startsWith('#')) {
                safeNode.setAttribute('href', href);
            } else {
                try {
                    const url = new URL(href, linkBase);
                    if (url.protocol === 'https:' || url.protocol === 'mailto:') {
                        safeNode.href = url.href;
                        safeNode.target = '_blank';
                        safeNode.rel = 'noopener noreferrer';
                    }
                } catch {
                    safeNode.removeAttribute('href');
                }
            }
        }
    }

    sourceNode.childNodes.forEach(child => appendSafeMarkdownNode(child, safeNode, linkBase));
    target.append(safeNode);
}

function renderMarkdown(html, filePath, sha) {
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const content = document.createDocumentFragment();
    const linkBase = githubBlobUrl(filePath, sha);
    parsed.body.childNodes.forEach(node => appendSafeMarkdownNode(node, content, linkBase));
    elements.content.replaceChildren(content);
}

async function loadSelectedVersion() {
    const requestId = ++activeRequest;
    const commit = currentCommits.find(item => item.sha === elements.version.value);
    const file = availableFiles.find(item => item.path === elements.language.value);
    if (!commit || !file) return;

    elements.version.disabled = true;
    elements.content.hidden = true;
    elements.sourceLink.hidden = true;
    setStatus('Loading this policy version from GitHub...');

    try {
        const url = `${apiBase}/contents/${encodePath(file.path)}?ref=${encodeURIComponent(commit.sha)}`;
        const response = await fetch(url, { headers: apiHeaders('application/vnd.github.html+json') });
        if (!response.ok) {
            throw new Error(`Could not load the policy file (${response.status}).`);
        }
        const html = await response.text();
        if (requestId !== activeRequest) return;

        renderMarkdown(html, file.path, commit.sha);
        elements.sourceLink.href = githubBlobUrl(file.path, commit.sha);
        elements.sourceLink.hidden = false;
        elements.content.hidden = false;
        const date = commitDate(commit);
        setStatus(`Showing ${languageLabel(file.name)} · ${date ? new Date(date).toLocaleDateString() : 'date unknown'} · ${commit.sha.slice(0, 7)}`);
    } catch (error) {
        if (requestId !== activeRequest) return;
        setStatus(`${error.message} Public repositories are required; do not put a GitHub access token in this page.`);
    } finally {
        if (requestId === activeRequest) elements.version.disabled = false;
    }
}

async function loadVersions() {
    const requestId = ++activeRequest;
    const file = availableFiles.find(item => item.path === elements.language.value);
    if (!file) return;

    elements.version.disabled = true;
    elements.content.hidden = true;
    elements.sourceLink.hidden = true;
    setStatus('Loading version history from GitHub...');

    try {
        const params = new URLSearchParams({
            path: file.path,
            sha: PRIVACY_SOURCE.branch,
            per_page: '100'
        });
        const commits = await fetchJson(`${apiBase}/commits?${params}`);
        if (requestId !== activeRequest) return;
        if (!Array.isArray(commits) || commits.length === 0) {
            throw new Error(`No commit history found for ${file.name}.`);
        }

        currentCommits = commits;
        elements.version.replaceChildren(...commits.map(commit => {
            const option = document.createElement('option');
            option.value = commit.sha;
            option.textContent = formatCommit(commit);
            return option;
        }));
        elements.version.disabled = false;
        await loadSelectedVersion();
    } catch (error) {
        if (requestId !== activeRequest) return;
        setStatus(`${error.message} Confirm the repository is public and the configured branch and directory are correct.`);
    }
}

async function initializePrivacyPage() {
    if (!isConfigured) {
        setStatus('Set PRIVACY_SOURCE.repository in privacy/privacy.js to your public GitHub repository (owner/repository).');
        return;
    }

    const directory = PRIVACY_SOURCE.directory.replace(/^\/+|\/+$/g, '');
    const path = directory ? `/${encodePath(directory)}` : '';
    const url = `${apiBase}/contents${path}?ref=${encodeURIComponent(PRIVACY_SOURCE.branch)}`;

    try {
        const entries = await fetchJson(url);
        if (!Array.isArray(entries)) throw new Error('The configured path is not a GitHub directory.');

        availableFiles = entries
            .filter(entry => entry.type === 'file' && /^PRIVACY(?:\.[a-z]{2}(?:-[a-z0-9]+)*)?\.md$/i.test(entry.name))
            .sort((a, b) => {
                if (a.name.toLowerCase() === 'privacy.md') return -1;
                if (b.name.toLowerCase() === 'privacy.md') return 1;
                return a.name.localeCompare(b.name);
            });

        if (availableFiles.length === 0) {
            throw new Error('No PRIVACY.md or PRIVACY.<language>.md files were found in the configured directory.');
        }

        elements.language.replaceChildren(...availableFiles.map(file => {
            const option = document.createElement('option');
            option.value = file.path;
            option.textContent = languageLabel(file.name);
            return option;
        }));
        elements.language.disabled = false;
        elements.language.addEventListener('change', loadVersions);
        elements.version.addEventListener('change', loadSelectedVersion);
        await loadVersions();
    } catch (error) {
        setStatus(`${error.message} Check the GitHub repository settings in privacy/privacy.js.`);
    }
}

initializePrivacyPage();