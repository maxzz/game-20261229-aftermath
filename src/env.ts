/** The bindings the platform injects at deploy. Keep in step with `app.manifest.json`. */
export interface Env {
    /** Static client files (dist/client), served first. */
    ASSETS: Fetcher;
    /** "dev" | "prod" */
    HF_ENV?: string;
    /** This app's subdomain label. */
    APP_SLUG?: string;
}
