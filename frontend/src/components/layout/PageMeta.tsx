import type { ReactNode } from "react";
import { Helmet } from "react-helmet-async";

export const SITE_URL = "https://www.infiniteloldle.com";

export type PageMetaProps = {
  title: string;
  description: string;
  path: string;
  noIndex?: boolean;
  children?: ReactNode;
};

export default function PageMeta({
  title,
  description,
  path,
  noIndex = false,
  children,
}: PageMetaProps) {
  const url = SITE_URL + path;
  return (
    <Helmet>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={url} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={url} />
      {noIndex && <meta name="robots" content="noindex, nofollow" />}
      {children}
    </Helmet>
  );
}
