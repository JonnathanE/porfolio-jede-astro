import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

import { TECHNOLOGIES, type TechId } from "@/constants/technologies";

const techIds = Object.keys(TECHNOLOGIES) as [TechId, ...TechId[]];

const blog = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/blog" }),
  schema: z.object({
    title: z.string(),
    excerpt: z.string(),
    date: z.coerce.date(),
    category: z.string(),
    tags: z.array(z.string()),
    featured: z.boolean().default(false),
    draft: z.boolean().default(false),
  }),
});

const projects = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/projects" }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      summary: z.string(),
      date: z.coerce.date(),
      tag: z.string(),
      category: z.string(),
      role: z.string().optional(),
      tech: z.array(z.enum(techIds)),
      // La primera imagen es la portada de la tarjeta; sin imágenes se muestra un marcador.
      images: z.array(image()).default([]),
      siteUrl: z.url().optional(),
      repoUrl: z.url().optional(),
      draft: z.boolean().default(false),
    }),
});

export const collections = { blog, projects };
