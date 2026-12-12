import { getCollection, type CollectionEntry } from "astro:content";

export type Project = CollectionEntry<"projects">;

const dateFormatter = new Intl.DateTimeFormat("es", {
  month: "long",
  year: "numeric",
  // Las fechas del frontmatter (YYYY-MM-DD) se interpretan en UTC.
  timeZone: "UTC",
});

export const getProjects = async (): Promise<Project[]> => {
  // Los borradores solo se muestran en desarrollo.
  const projects = await getCollection(
    "projects",
    ({ data }) => import.meta.env.DEV || !data.draft,
  );
  return projects.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
};

export const formatProjectDate = (date: Date): string => {
  const formatted = dateFormatter.format(date).replace(" de ", " ");
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
};
