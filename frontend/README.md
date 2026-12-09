# ConcertTracker Frontend

The frontend is the web interface for [ConcertTracker](../README.md). It uses Vue 3, TypeScript, and Vite and calls the [backend REST API](../backend/README.md) with Axios.

## Features

- View recent and upcoming concerts on the dashboard.
- Add a concert using **Add event** and edit existing entries from the concert details view.
- View and edit bands and venues in their own detail views.
- Add companions to a concert and maintain setlists for individual performances.
- Browse searchable lists of concerts, bands, performances, venues, and companions.
- View concert attendance, performance, and ticket spending statistics and enable dark mode in Settings.

## Run locally

Start the API following the [backend instructions](../backend/README.md). Then run the following commands from the `frontend` directory using the Node.js version pinned in the project's [.nvmrc](../.nvmrc).

```bash
npm ci
npm run dev
```

Open the [dashboard](http://localhost:5173). The frontend connects to `http://localhost:4242/api` by default. If your API runs at a different address, set `VITE_API_BASE_URL` in a `.env.local` file in the `frontend` directory and restart the development server.

## Production build

```bash
npm run build
npm run preview
```

The build writes static files to `dist/`. Use `npm run preview` to view the build locally. Vite reads `VITE_API_BASE_URL` at build time.

To build the Docker image, run the following command from the `frontend` directory.

```bash
docker build -t schisskiss/concerttracker_frontend .
```

In the Docker image, Nginx serves the static files and proxies requests under `/api` to the backend service on port 4242. The Docker build uses `/api` as its default API base URL.
