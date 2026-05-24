import { useEffect, useMemo, useState } from 'react';
import {
  ArcElement,
  Chart as ChartJS,
  Legend,
  Tooltip,
} from 'chart.js';
import { Doughnut } from 'react-chartjs-2';
import ReactMarkdown from 'react-markdown';

ChartJS.register(ArcElement, Tooltip, Legend);

const GITHUB_API_BASE_URL = 'https://api.github.com';
const THEME_STORAGE_KEY = 'github-portfolio-theme';
const DEFAULT_README_MESSAGE = 'Select a repository card to preview its README.';
const chartColors = ['#2563eb', '#16a34a', '#f59e0b', '#dc2626', '#7c3aed', '#0891b2'];

const fallbackStats = [
  { label: 'Followers', value: '1.8k' },
  { label: 'Following', value: '128' },
  { label: 'Public repositories', value: '42' },
];

const fallbackProjects = [
  {
    name: 'portfolio-generator',
    description: 'Generate a developer portfolio from GitHub profile data.',
    language: 'React',
    stars: 248,
    forks: 36,
    updatedAt: 'Demo data',
    url: '#',
  },
  {
    name: 'issue-dashboard',
    description: 'Track open source issues and pull request status in one dashboard.',
    language: 'TypeScript',
    stars: 156,
    forks: 22,
    updatedAt: 'Demo data',
    url: '#',
  },
  {
    name: 'api-starter-kit',
    description: 'Backend API template with auth, logging, and testing setup.',
    language: 'Node.js',
    stars: 91,
    forks: 14,
    updatedAt: 'Demo data',
    url: '#',
  },
];

const fallbackLanguageStats = [
  { language: 'React', count: 4 },
  { language: 'TypeScript', count: 3 },
  { language: 'Node.js', count: 2 },
  { language: 'CSS', count: 2 },
  { language: 'Testing', count: 1 },
];

const languageChartOptions = {
  maintainAspectRatio: false,
  cutout: '62%',
  plugins: {
    legend: {
      position: 'bottom',
      labels: {
        boxWidth: 12,
        boxHeight: 12,
        padding: 16,
        usePointStyle: true,
      },
    },
    tooltip: {
      callbacks: {
        label(context) {
          return `${context.label}: ${context.parsed} projects`;
        },
      },
    },
  },
};

async function requestGitHub(endpoint, errorMessage) {
  let response;

  try {
    response = await fetch(`${GITHUB_API_BASE_URL}${endpoint}`, {
      headers: {
        Accept: 'application/vnd.github+json',
      },
    });
  } catch {
    throw new Error('Network error. Check your internet connection and try again.');
  }

  if (!response.ok) {
    if (response.status === 404) {
      throw new Error('No GitHub user was found for that username.');
    }

    if (response.status === 403) {
      throw new Error('GitHub API rate limit reached. Please wait a moment and try again.');
    }

    throw new Error(errorMessage);
  }

  return response.json();
}

async function fetchGitHubUser(username) {
  return requestGitHub(`/users/${username}`, 'Failed to fetch GitHub user profile.');
}

async function fetchGitHubRepos(username) {
  return requestGitHub(
    `/users/${username}/repos?sort=updated&per_page=6`,
    'Failed to fetch GitHub repositories.',
  );
}

function decodeBase64Content(content) {
  const normalizedContent = content.replace(/\s/g, '');
  const binaryString = window.atob(normalizedContent);
  const bytes = Uint8Array.from(binaryString, (character) => character.charCodeAt(0));

  return new TextDecoder('utf-8').decode(bytes);
}

async function fetchGitHubReadme(owner, repoName) {
  let response;

  try {
    response = await fetch(`${GITHUB_API_BASE_URL}/repos/${owner}/${repoName}/readme`, {
      headers: {
        Accept: 'application/vnd.github+json',
      },
    });
  } catch {
    throw new Error('Network error. Check your internet connection and try again.');
  }

  if (response.status === 404) {
    throw new Error('This repository does not have a README.');
  }

  if (!response.ok) {
    if (response.status === 403) {
      throw new Error('GitHub API rate limit reached. Please wait a moment and try again.');
    }

    throw new Error('Failed to fetch repository README.');
  }

  const readmeData = await response.json();

  if (!readmeData.content) {
    throw new Error('This repository does not have a README.');
  }

  return decodeBase64Content(readmeData.content);
}

function formatUpdatedDate(dateString) {
  if (!dateString) {
    return 'Unknown';
  }

  return new Intl.DateTimeFormat('en', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(dateString));
}

function createLanguageChartData(languageStats) {
  return {
    labels: languageStats.map((item) => item.language),
    datasets: [
      {
        label: 'Repository count',
        data: languageStats.map((item) => item.count),
        backgroundColor: languageStats.map(
          (_, index) => chartColors[index % chartColors.length],
        ),
        borderWidth: 0,
      },
    ],
  };
}

function createLanguageStats(repos) {
  const languageCounts = repos.reduce((counts, repo) => {
    if (!repo.language) {
      return counts;
    }

    return {
      ...counts,
      [repo.language]: (counts[repo.language] || 0) + 1,
    };
  }, {});

  const stats = Object.entries(languageCounts)
    .map(([language, count]) => ({ language, count }))
    .sort((first, second) => second.count - first.count);

  return {
    stats,
    chartData: createLanguageChartData(stats),
  };
}

function getInitialTheme() {
  const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);

  if (savedTheme === 'dark' || savedTheme === 'light') {
    return savedTheme;
  }

  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getErrorCardTitle(message) {
  if (message.includes('No GitHub user')) {
    return 'User not found';
  }

  if (message.includes('rate limit')) {
    return 'API limit reached';
  }

  if (message.includes('Network error')) {
    return 'Network issue';
  }

  return 'Request failed';
}

function App() {
  const [theme, setTheme] = useState(getInitialTheme);
  const [username, setUsername] = useState('');
  const [searchError, setSearchError] = useState('');
  const [searchResult, setSearchResult] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [userRepos, setUserRepos] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedRepo, setSelectedRepo] = useState(null);
  const [readmeContent, setReadmeContent] = useState('');
  const [readmeMessage, setReadmeMessage] = useState(DEFAULT_README_MESSAGE);
  const [isReadmeLoading, setIsReadmeLoading] = useState(false);

  const isDark = theme === 'dark';

  useEffect(() => {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    document.documentElement.classList.toggle('theme-dark', theme === 'dark');
    document.documentElement.classList.toggle('theme-light', theme === 'light');
  }, [theme]);

  const displayedProjects = useMemo(
    () =>
      userRepos.length
        ? userRepos.map((repo) => ({
            name: repo.name,
            description: repo.description || 'No description',
            language: repo.language || 'Unknown',
            stars: repo.stargazers_count,
            forks: repo.forks_count,
            updatedAt: formatUpdatedDate(repo.updated_at),
            url: repo.html_url,
          }))
        : fallbackProjects,
    [userRepos],
  );

  const { stats: languageStats, chartData: languageChartData } = useMemo(
    () =>
      userRepos.length
        ? createLanguageStats(userRepos)
        : {
            stats: fallbackLanguageStats,
            chartData: createLanguageChartData(fallbackLanguageStats),
          },
    [userRepos],
  );

  const maxLanguageCount = useMemo(
    () => Math.max(...languageStats.map((item) => item.count), 1),
    [languageStats],
  );
  const hasLanguageChartData = userRepos.length > 0 && languageStats.length > 0;

  const portfolioSummary = useMemo(() => {
    const recentlyUpdatedRepo = userRepos
      .slice()
      .sort((first, second) => new Date(second.updated_at) - new Date(first.updated_at))[0];

    return {
      totalProjects: userProfile?.public_repos || userRepos.length,
      totalStars: userRepos.reduce((total, repo) => total + repo.stargazers_count, 0),
      totalForks: userRepos.reduce((total, repo) => total + repo.forks_count, 0),
      topLanguage: languageStats[0]?.language || '-',
      recentlyUpdatedProject: recentlyUpdatedRepo?.name || '-',
    };
  }, [languageStats, userProfile, userRepos]);

  const summaryCards = useMemo(
    () => [
      {
        icon: 'PR',
        label: 'Total projects',
        value: portfolioSummary.totalProjects,
      },
      {
        icon: 'ST',
        label: 'Total stars',
        value: portfolioSummary.totalStars,
      },
      {
        icon: 'FK',
        label: 'Total forks',
        value: portfolioSummary.totalForks,
      },
      {
        icon: 'LG',
        label: 'Top language',
        value: portfolioSummary.topLanguage,
      },
      {
        icon: 'UP',
        label: 'Recently updated',
        value: portfolioSummary.recentlyUpdatedProject,
      },
    ],
    [portfolioSummary],
  );

  const displayedStats = userProfile
    ? [
        { label: 'Followers', value: userProfile.followers },
        { label: 'Following', value: userProfile.following },
        { label: 'Public repositories', value: userProfile.public_repos },
      ]
    : fallbackStats;

  const resetReadmePreview = (message = DEFAULT_README_MESSAGE) => {
    setSelectedRepo(null);
    setReadmeContent('');
    setReadmeMessage(message);
    setIsReadmeLoading(false);
  };

  const handleSearch = async (event) => {
    event.preventDefault();

    const trimmedUsername = username.trim();

    if (!trimmedUsername) {
      setSearchResult(null);
      setUserProfile(null);
      setUserRepos([]);
      resetReadmePreview();
      setSearchError('Please enter a GitHub username.');
      return;
    }

    try {
      setIsLoading(true);
      setSearchError('');
      setSearchResult(null);
      resetReadmePreview('Load repositories first, then select a project card.');

      const [user, repos] = await Promise.all([
        fetchGitHubUser(trimmedUsername),
        fetchGitHubRepos(trimmedUsername),
      ]);

      setUserProfile(user);
      setUserRepos(repos);
      setSearchResult({
        username: trimmedUsername,
        status: 'success',
      });
    } catch (error) {
      setUserProfile(null);
      setUserRepos([]);
      setSearchResult(null);
      resetReadmePreview();
      setSearchError(
        error instanceof Error
          ? error.message
          : 'Something went wrong while calling the GitHub API.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleRepoSelect = async (project) => {
    if (!userProfile?.login) {
      setSelectedRepo(project);
      setReadmeContent('');
      setReadmeMessage('Search for a GitHub user first to preview a real repository README.');
      return;
    }

    try {
      setSelectedRepo(project);
      setReadmeContent('');
      setReadmeMessage('');
      setIsReadmeLoading(true);

      const readme = await fetchGitHubReadme(userProfile.login, project.name);

      setReadmeContent(readme);
    } catch (error) {
      setReadmeMessage(
        error instanceof Error
          ? error.message
          : 'Something went wrong while loading the README.',
      );
    } finally {
      setIsReadmeLoading(false);
    }
  };

  return (
    <main className={`app theme-${theme}`} data-theme={theme}>
      <header className="site-header">
        <a className="brand" href="/" aria-label="GitHub Portfolio Generator home">
          <span className="brand-mark">GP</span>
          <span>GitHub Portfolio Generator</span>
        </a>

        <nav className="header-nav" aria-label="Primary navigation">
          <a href="#profile">Profile</a>
          <a href="#projects">Projects</a>
          <a href="#readme">README</a>
          <a href="#stack">Stack</a>
        </nav>

        <button
          className="theme-toggle"
          type="button"
          onClick={() => setTheme(isDark ? 'light' : 'dark')}
          aria-pressed={isDark}
          aria-label={`Switch to ${isDark ? 'light' : 'dark'} mode`}
        >
          {isDark ? 'Light' : 'Dark'}
        </button>
      </header>

      <section className="search-section" aria-labelledby="search-title">
        <div className="search-copy">
          <p className="eyebrow">Developer Portfolio Builder</p>
          <h1 id="search-title">Create a developer portfolio from a GitHub username</h1>
          <p>
            Search for a username first. The result is stored in React state and can now
            be populated from the GitHub API.
          </p>
        </div>

        <form className="search-form" onSubmit={handleSearch} noValidate>
          <label htmlFor="github-username">GitHub username</label>
          <div className="input-row">
            <input
              id="github-username"
              name="github-username"
              type="text"
              value={username}
              onChange={(event) => {
                setUsername(event.target.value);
                if (searchError) {
                  setSearchError('');
                }
              }}
              placeholder="octocat"
              autoComplete="username"
              aria-describedby={searchError ? 'search-error' : 'search-status'}
              aria-invalid={Boolean(searchError)}
              disabled={isLoading}
            />
            <button type="submit" disabled={isLoading}>
              {isLoading && <span className="button-spinner" aria-hidden="true" />}
              {isLoading ? 'Searching...' : 'Search'}
            </button>
          </div>

          {searchError ? (
            <p className="form-message form-message-error" id="search-error" role="alert">
              {searchError}
            </p>
          ) : (
            <p className="form-message" id="search-status">
              {isLoading && 'Fetching GitHub profile and repositories...'}
              {!isLoading &&
                searchResult &&
                `Loaded GitHub data for "${searchResult.username}".`}
              {!isLoading && !searchResult && 'Enter a username to fetch GitHub data.'}
            </p>
          )}
          {searchError && (
            <div className="error-card" role="alert">
              <strong>{getErrorCardTitle(searchError)}</strong>
              <p>{searchError}</p>
            </div>
          )}
        </form>
      </section>

      <section className="dashboard-grid" aria-label="Portfolio result preview">
        <article className="panel profile-panel" id="profile">
          <div className="section-heading">
            <p className="eyebrow">GitHub Profile</p>
            <h2>Profile information</h2>
          </div>

          {isLoading ? (
            <div className="profile-skeleton" aria-label="Loading profile">
              <span className="skeleton skeleton-avatar" />
              <div className="skeleton-lines">
                <span className="skeleton skeleton-title" />
                <span className="skeleton skeleton-text" />
                <span className="skeleton skeleton-text skeleton-short" />
              </div>
            </div>
          ) : (
            <>
              <div className="profile-summary">
                {userProfile?.avatar_url ? (
                  <img
                    className="avatar"
                    src={userProfile.avatar_url}
                    alt={`${userProfile.login} avatar`}
                  />
                ) : (
                  <div className="avatar" aria-hidden="true">
                    GH
                  </div>
                )}
                <div>
                  <h3>{userProfile?.name || userProfile?.login || 'demo-user'}</h3>
                  <p>
                    {userProfile?.login ? `@${userProfile.login}` : 'Frontend Engineer'}
                    {userProfile?.location ? ` - ${userProfile.location}` : ' - Seoul, KR'}
                  </p>
                  <p className="profile-bio">
                    {userProfile?.bio ||
                      'This area is ready for GitHub API profile data such as avatar, bio, location, followers, and repository counts.'}
                  </p>
                  {userProfile?.html_url && (
                    <a
                      className="profile-link"
                      href={userProfile.html_url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      View GitHub profile
                    </a>
                  )}
                </div>
              </div>

              <div className="stats-grid">
                {displayedStats.map((item) => (
                  <div className="stat-item" key={item.label}>
                    <strong>{item.value}</strong>
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </article>

        <article className="panel summary-panel" aria-label="Portfolio summary">
          <div className="section-heading">
            <p className="eyebrow">Portfolio Summary</p>
            <h2>GitHub activity overview</h2>
          </div>

          <div className="summary-grid">
            {isLoading
              ? Array.from({ length: 5 }).map((_, index) => (
                  <div className="summary-card summary-card-skeleton" key={index}>
                    <span className="skeleton summary-icon-skeleton" />
                    <span className="skeleton skeleton-title" />
                    <span className="skeleton skeleton-text skeleton-short" />
                  </div>
                ))
              : summaryCards.map((card) => (
                  <div className="summary-card" key={card.label}>
                    <span className="summary-icon" aria-hidden="true">
                      {card.icon}
                    </span>
                    <strong>{card.value}</strong>
                    <span>{card.label}</span>
                  </div>
                ))}
          </div>
        </article>

        <article className="panel projects-panel" id="projects">
          <div className="section-heading">
            <p className="eyebrow">Repositories</p>
            <h2>Project list</h2>
          </div>

          <div className="project-list">
            {isLoading ? (
              Array.from({ length: 4 }).map((_, index) => (
                <article className="project-card project-card-skeleton" key={index}>
                  <span className="skeleton skeleton-title" />
                  <span className="skeleton skeleton-text" />
                  <span className="skeleton skeleton-text skeleton-short" />
                  <div className="project-meta">
                    <span className="skeleton skeleton-badge" />
                    <span className="skeleton skeleton-badge" />
                    <span className="skeleton skeleton-badge" />
                    <span className="skeleton skeleton-badge skeleton-wide" />
                  </div>
                </article>
              ))
            ) : (
              displayedProjects.map((project) => (
                <article
                  className={`project-card ${
                    selectedRepo?.name === project.name ? 'project-card-selected' : ''
                  }`}
                  key={project.name}
                  onClick={() => handleRepoSelect(project)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      handleRepoSelect(project);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                >
                  <div className="project-card-header">
                    <h3>{project.name}</h3>
                    <p>{project.description}</p>
                  </div>
                  <div className="project-meta">
                    <span className="meta-badge meta-language">{project.language}</span>
                    <span className="meta-badge meta-stars">{project.stars} stars</span>
                    <span className="meta-badge meta-forks">{project.forks} forks</span>
                    <span className="meta-badge meta-updated">Updated {project.updatedAt}</span>
                  </div>
                  {project.url && project.url !== '#' && (
                    <a
                      className="repo-link"
                      href={project.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(event) => event.stopPropagation()}
                    >
                      View repository
                    </a>
                  )}
                </article>
              ))
            )}
          </div>
        </article>

        <article className="panel readme-panel" id="readme">
          <div className="section-heading">
            <p className="eyebrow">README Preview</p>
            <h2>{selectedRepo ? `${selectedRepo.name} README` : 'README preview'}</h2>
          </div>

          <div className="readme-preview">
            {isReadmeLoading && <p className="readme-state">Loading README...</p>}
            {!isReadmeLoading && readmeContent && (
              <ReactMarkdown className="readme-content">{readmeContent}</ReactMarkdown>
            )}
            {!isReadmeLoading && !readmeContent && (
              <p className="readme-state">{readmeMessage}</p>
            )}
          </div>
        </article>

        <article className="panel stack-panel" id="stack">
          <div className="section-heading">
            <p className="eyebrow">Tech Stack</p>
            <h2>Tech stack visualization</h2>
          </div>

          {hasLanguageChartData ? (
            <div className="chart-panel">
              <div className="doughnut-chart" aria-label="Language distribution chart">
                <Doughnut data={languageChartData} options={languageChartOptions} />
              </div>

              <div className="stack-list">
                {languageStats.map((tech) => (
                  <div className="stack-item" key={tech.language}>
                    <div className="stack-label">
                      <span>{tech.language}</span>
                      <strong>{tech.count} projects</strong>
                    </div>
                    <div className="stack-track" aria-hidden="true">
                      <span style={{ width: `${(tech.count / maxLanguageCount) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="chart-empty">
              Search repositories to display a language distribution chart.
            </p>
          )}
        </article>
      </section>

      <footer className="site-footer">
        <p>GitHub Portfolio Generator</p>
        <p>A developer tool for turning GitHub profile data into a portfolio draft.</p>
      </footer>
    </main>
  );
}

export default App;
