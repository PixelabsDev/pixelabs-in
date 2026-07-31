import { auth, defineMcp } from "@lovable.dev/mcp-js";
import searchPosts from "./tools/search-posts";
import getPost from "./tools/get-post";
import createPost from "./tools/create-post";
import listSupportTickets from "./tools/list-support-tickets";
import createSupportTicket from "./tools/create-support-ticket";

const projectRef = import.meta.env.VITE_SUPABASE_PROJECT_ID ?? "project-ref-unset";

export default defineMcp({
  name: "pixelabs-in",
  title: "Pixelabs.in",
  version: "0.1.0",
  instructions:
    "Tools for Pixelabs.in, a blogging site. Read and search published posts, create posts as the signed-in author, and open or review support tickets.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [searchPosts, getPost, createPost, listSupportTickets, createSupportTicket],
});
