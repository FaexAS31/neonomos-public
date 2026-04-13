import type { HierarchyNode } from "@/types";

interface ArticleRow {
  id: string;
  book: string;
  title: string;
  chapter: string;
  articleNum: string;
  hasRelations: boolean;
}

export function buildHierarchyTree(articles: ArticleRow[]): HierarchyNode[] {
  const bookMap = new Map<string, HierarchyNode>();

  for (const art of articles) {
    // Book level
    if (!bookMap.has(art.book)) {
      bookMap.set(art.book, {
        id: `book-${art.book}`,
        label: art.book,
        type: "book",
        children: [],
      });
    }
    const bookNode = bookMap.get(art.book)!;

    // Title level
    let titleNode = bookNode.children?.find((t) => t.label === art.title);
    if (!titleNode) {
      titleNode = {
        id: `title-${art.book}-${art.title}`,
        label: art.title,
        type: "title",
        children: [],
      };
      bookNode.children!.push(titleNode);
    }

    // Chapter level
    let chapterNode = titleNode.children?.find((c) => c.label === art.chapter);
    if (!chapterNode) {
      chapterNode = {
        id: `chapter-${art.book}-${art.title}-${art.chapter}`,
        label: art.chapter,
        type: "chapter",
        children: [],
      };
      titleNode.children!.push(chapterNode);
    }

    // Article leaf
    chapterNode.children!.push({
      id: `article-${art.id}`,
      label: `Art. ${art.articleNum}`,
      type: "article",
      articleId: art.id,
      hasRelations: art.hasRelations,
    });
  }

  return Array.from(bookMap.values());
}
