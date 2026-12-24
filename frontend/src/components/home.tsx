"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { SidebarNavigation } from "./sidebar";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Heart,
  MessageCircle,
  Share,
  MoreHorizontal,
  Send,
  ImagePlay,
  Smile,
  Search,
} from "lucide-react";
import { useNotificationCount } from "@/lib/notifications";
import EmojiPicker, { Theme } from "emoji-picker-react";
import GifPicker from "gif-picker-react";
import { addMessageListener } from "@/lib/websocket";
import { siteConfig } from "@/config/site.config";
import { fileUrl } from "@/lib/urls";

interface Comment {
  image?: string;
  id: string;
  author: {
    name: string;
    username: string;
    avatar: string;
  };
  content: string;
  createdAt: string;
  likes: number;
  isLiked: boolean;
  parentId?: string;
  replies?: Comment[];
}

interface Post {
  id: string;
  author: {
    name: string;
    username: string;
    avatar: string;
  };
  content: string;
  image?: string;
  createdAt: string;
  likes: number;
  comments: number;
  shares: number;
  isLiked: boolean;
  privacy: "public" | "almost-private" | "private";
  commentsList?: Comment[];
}

interface HomeFeedProps {
  onNewPost?: () => void;
  onNavigate?: (itemId: string) => void;
}

function HomeFeed({ onNewPost }: HomeFeedProps) {
  const router = useRouter();
  const notificationCount = useNotificationCount();

  const [postsState, setPostsState] = useState<Post[]>([]);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [showComments, setShowComments] = useState<{
    [key: string]: boolean;
  }>({});
  const [newComment, setNewComment] = useState<{
    [key: string]: string;
  }>({});
  const [replyingTo, setReplyingTo] = useState<{
    [key: string]: string | null;
  }>({});
  const [showEmojiPicker, setShowEmojiPicker] = useState<{
    [key: string]: boolean;
  }>({});
  const [showGifPicker, setShowGifPicker] = useState<{
    [key: string]: boolean;
  }>({});

  useEffect(() => {
    return addMessageListener((data) => handleWsEvent(data));
  }, []);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const handleWsEvent = (data: any) => {
    switch (data.channel) {
      case "new-post":
        setPostsState((prevPosts) => [data.payload.post, ...prevPosts]);
        break;
      default:
        break;
    }
  };

  useEffect(() => {
    const fetchPosts = async () => {
      try {
        const res = await fetch(`${siteConfig.domain}/api/get-posts`, {
          credentials: "include",
        });

        const data = await res.json();
        setPostsState(data.posts || []);
      } catch (err) {
        console.error("Failed to fetch posts", err);
      }
    };

    fetchPosts();
  }, []);

  const handleLike = async (postId: string) => {
    setPostsState((prevPosts) =>
      prevPosts.map((post) =>
        post.id === postId
          ? {
              ...post,
              isLiked: !post.isLiked,
              likes: !post.isLiked
                ? post.likes + 1
                : Math.max(0, post.likes - 1),
            }
          : post
      )
    );
  };

  const handleEmojiSelect = (emoji: string, postId: string) => {
    setNewComment((prev) => ({
      ...prev,
      [postId]: (prev[postId] || "") + emoji,
    }));
  };

  const handleGifSelect = (gifUrl: string, postId: string) => {
    setNewComment((prev) => ({
      ...prev,
      [postId]: (prev[postId] || "") + `![GIF](${gifUrl})`,
    }));

    setShowGifPicker((prev) => ({
      ...prev,
      [postId]: false,
    }));
  };

  const toggleComments = async (postId: string) => {
    try {
      const res = await fetch(
        `${siteConfig.domain}/api/get-comments/${postId}`,
        {
          method: "GET",
          credentials: "include",
        }
      );

      if (!res.ok) throw new Error("Failed to fetch comments");

      const data = await res.json();

      setPostsState((prevPosts) =>
        prevPosts.map((post) =>
          post.id === postId
            ? {
                ...post,
                commentsList: data || [],
              }
            : post
        )
      );
    } catch (err) {
      console.error("Failed to fetch comments", err);
    }

    setShowComments((prev) => ({
      ...prev,
      [postId]: !prev[postId],
    }));
  };

  const handleCommentSubmit = async (
    postId: string,
    parentCommentId?: string
  ) => {
    const commentText = newComment[postId];

    if (!commentText?.trim()) return;

    try {
      const res = await fetch(`${siteConfig.domain}/api/create-comment`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          content: commentText,
          parentCommentId: parentCommentId || null,
          postId: postId,
          type: "text",
        }),
      });

      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(text || "Failed to post comment");
      }

      let data: any;

      try {
        data = await res.json();
      } catch {
        throw new Error("Failed to parse server response");
      }

      console.log("New comment:", data);

      setPostsState((prevPosts) =>
        prevPosts.map((post) =>
          post.id === postId
            ? {
                ...post,
                comments: post.comments + 1,
                commentsList: post.commentsList
                  ? parentCommentId
                    ? post.commentsList.map((comment) => {
                        if (comment.id === parentCommentId) {
                          return {
                            ...comment,
                            replies: [...(comment.replies || []), data],
                          };
                        }

                        return comment;
                      })
                    : [...post.commentsList, data]
                  : [data],
              }
            : post
        )
      );

      setNewComment((prev) => ({
        ...prev,
        [postId]: "",
      }));

      setReplyingTo((prev) => ({
        ...prev,
        [postId]: null,
      }));
    } catch (err) {
      console.error("Failed to post comment", err);
    }
  };

  const handleCommentLike = async (commentId: string, postId: string) => {
    setPostsState((prevPosts) =>
      prevPosts.map((post) => {
        if (post.id !== postId || !post.commentsList) return post;

        const toggleInList = (list: Comment[]): Comment[] =>
          list.map((comment) => {
            if (comment.id === commentId) {
              const newIsLiked = !comment.isLiked;

              return {
                ...comment,
                isLiked: newIsLiked,
                likes: newIsLiked
                  ? (comment.likes || 0) + 1
                  : Math.max(0, (comment.likes || 0) - 1),
              };
            }

            if (comment.replies && comment.replies.length) {
              return {
                ...comment,
                replies: toggleInList(comment.replies),
              };
            }

            return comment;
          });

        return {
          ...post,
          commentsList: toggleInList(post.commentsList),
        };
      })
    );
  };

  const updateCommentLikes = (
    comments: Comment[],
    commentId: string,
    isLiked: boolean
  ): Comment[] => {
    return comments.map((comment) => {
      if (comment.id === commentId) {
        return {
          ...comment,
          isLiked,
          likes: isLiked ? comment.likes + 1 : comment.likes - 1,
        };
      }

      if (comment.replies) {
        return {
          ...comment,
          replies: updateCommentLikes(comment.replies, commentId, isLiked),
        };
      }

      return comment;
    });
  };

  const handleReply = (postId: string, commentId: string) => {
    setReplyingTo((prev) => ({
      ...prev,
      [postId]: commentId,
    }));
  };

  const handleNewPost = () => {
    onNewPost?.();
    console.log("New Post button clicked from HomeFeed");
  };

  const toggleMobileMenu = () => {
    setIsMobileMenuOpen(!isMobileMenuOpen);
  };

  const renderComment = (
    comment: Comment,
    postId: string,
    isReply = false
  ) => {
    return (
      <div
        key={comment.id}
        className={`${
          isReply ? "ml-8 mt-2" : "mt-4"
        } border-l-2 border-border pl-4`}
      >
        <div className="flex items-start gap-3">
          <Avatar className="h-8 w-8">
            <AvatarImage
              src={`${siteConfig.domain}/${comment.author.avatar}`}
              alt={comment.author.name}
            />

            <AvatarFallback className="bg-card text-xs text-foreground">
              {comment.author.name
                .split(" ")
                .map((n) => n[0])
                .join("")}
            </AvatarFallback>
          </Avatar>

          <div className="flex-1">
            <div className="rounded-xl border border-border bg-card p-3">
              <div className="mb-1 flex items-center gap-2">
                <span className="text-sm font-medium text-foreground">
                  {comment.author.name}
                </span>

                <span className="text-xs text-muted-foreground">
                  {new Date(comment.createdAt).toLocaleString()}
                </span>
              </div>

              <p className="text-sm text-foreground">{comment.content}</p>

              {comment.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={fileUrl(comment.image, "comment")}
                  alt="Comment image"
                  className="mt-2 max-w-[280px] rounded-lg"
                />
              )}
            </div>

            <div className="mt-2 flex items-center gap-4">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleCommentLike(comment.id, postId)}
                className={`flex h-6 items-center gap-1 px-2 ${
                  comment.isLiked ? "text-red-500" : "text-muted-foreground"
                }`}
              >
                <Heart
                  className={`h-3 w-3 ${
                    comment.isLiked ? "fill-current" : ""
                  }`}
                />

                <span className="text-xs">{comment.likes}</span>
              </Button>

              {!isReply && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleReply(postId, comment.id)}
                  className="flex h-6 items-center gap-1 px-2 text-muted-foreground"
                >
                  <MessageCircle className="h-3 w-3" />
                  <span className="text-xs">Reply</span>
                </Button>
              )}
            </div>

            {comment.replies &&
              comment.replies.map((reply) =>
                renderComment(reply, postId, true)
              )}
          </div>
        </div>
      </div>
    );
  };

  function showPostImage(imagePath: string) {
    if (!imagePath) return "";

    const cleanPath = imagePath.startsWith("/")
      ? imagePath.slice(1)
      : imagePath;

    return `${siteConfig.domain}/api/file?filetype=post&path=${cleanPath}`;
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <SidebarNavigation
        activeItem="home"
        onNewPost={handleNewPost}
        notificationCount={notificationCount}
        isMobileMenuOpen={isMobileMenuOpen}
        onMobileMenuToggle={toggleMobileMenu}
      />

      {/* Main Content */}
      <main className="flex min-w-0 flex-1 justify-center lg:ml-72 xl:mr-80">
        <div className="w-full max-w-[680px] px-4 pb-20 lg:pb-8">
          {/* Kinda Header */}
          <div className="sticky top-0 z-20 -mx-4 mb-6 flex items-center justify-between border-b border-border bg-background/90 px-4 pb-4 pt-5 backdrop-blur-xl">
            <div className="ml-12 flex items-center gap-3 lg:ml-0">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#171813] text-base font-black tracking-tighter text-[#c8f169]">
                k.
              </div>

              <div>
                <h2 className="text-xl font-black lowercase tracking-[-0.07em] text-foreground">
                  Kinda
                </h2>

                <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-muted-foreground">
                  Your circle, your space
                </p>
              </div>
            </div>

            <span className="rounded-full border border-border px-3 py-1 text-xs font-medium text-muted-foreground">
              Home
            </span>
          </div>

          {/* Posts Feed */}
          <div className="space-y-6">
            {postsState.map((post) => (
              <Card
                key={post.id}
                className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_12px_40px_rgba(25,28,15,0.08)] transition-all duration-300 hover:shadow-lg hover:shadow-[#171813]/5"
              >
                <CardContent className="p-0">
                  {/* Post Header */}
                  <div className="flex items-start justify-between p-5">
                    <div className="flex items-center gap-4">
                      <Avatar
                        className="h-12 w-12 cursor-pointer ring-2 ring-[#c8f169]/60 transition-transform hover:scale-105"
                        onClick={() =>
                          router.push(
                            `/profile/${
                              (post as any).author?.url || post.author.username
                            }`
                          )
                        }
                      >
                        <AvatarImage
                          src={
                            post.author.avatar
                              ? `${siteConfig.domain}${post.author.avatar}`
                              : `${siteConfig.domain}/uploads/default.jpg`
                          }
                          alt={post.author.name}
                        />

                        <AvatarFallback className="bg-[#c8f169]/25 font-bold text-[#5f7226]">
                          {post.author.name
                            .split(" ")
                            .map((n) => n[0])
                            .join("")}
                        </AvatarFallback>
                      </Avatar>

                      <div>
                        <div className="flex items-center gap-2">
                          <h3
                            className="cursor-pointer font-bold text-foreground transition-colors hover:text-[#5f7226]"
                            onClick={() =>
                              router.push(
                                `/profile/${
                                  (post as any).author?.url ||
                                  post.author.username
                                }`
                              )
                            }
                          >
                            {post.author.name}
                          </h3>
                        </div>

                        <p className="text-xs font-medium text-muted-foreground">
                          @{post.author.username} •{" "}
                          {new Date(post.createdAt).toLocaleString(undefined, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </p>
                      </div>
                    </div>

                    <Button
                      variant="ghost"
                      size="icon"
                      className="rounded-full text-muted-foreground hover:text-foreground"
                    >
                      <MoreHorizontal className="h-5 w-5" />
                    </Button>
                  </div>

                  {/* Post Content */}
                  <div className="px-5 pb-3">
                    <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-foreground/90">
                      {post.content}
                    </p>
                  </div>

                  {/* Post Image */}
                  {post.image && (
                    <div className="mt-2 w-full bg-black/5">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={showPostImage(post.image)}
                        alt="Post content"
                        className="h-auto max-h-[600px] w-full object-contain"
                        loading="lazy"
                      />
                    </div>
                  )}

                  {/* Post Actions */}
                  <div className="flex items-center justify-between border-t border-border bg-muted/30 px-5 py-3">
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleLike(post.id)}
                        className={`flex items-center gap-2 rounded-full px-4 transition-colors hover:bg-red-500/10 ${
                          post.isLiked
                            ? "text-red-500"
                            : "text-muted-foreground hover:text-red-500"
                        }`}
                      >
                        <Heart
                          className={`h-5 w-5 transition-transform active:scale-75 ${
                            post.isLiked ? "fill-current" : ""
                          }`}
                        />

                        <span className="font-medium">{post.likes}</span>
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleComments(post.id)}
                        className="flex items-center gap-2 rounded-full px-4 text-muted-foreground transition-colors hover:bg-blue-400/10 hover:text-blue-400"
                      >
                        <MessageCircle className="h-5 w-5" />
                        <span className="font-medium">{post.comments}</span>
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        className="flex items-center gap-2 rounded-full px-4 text-muted-foreground transition-colors hover:bg-green-400/10 hover:text-green-400"
                      >
                        <Share className="h-5 w-5" />
                        <span className="font-medium">{post.shares}</span>
                      </Button>
                    </div>
                  </div>

                  {/* Comments Section */}
                  {showComments[post.id] && (
                    <div className="animate-in slide-in-from-top-2 border-t border-border bg-muted/50 p-5 duration-200">
                      {/* Comment Input */}
                      <div className="mb-6 flex items-start gap-3">
                        <Avatar className="mt-1 h-9 w-9">
                          <AvatarImage
                            src={`${siteConfig.domain}/${post.author.avatar}`}
                            alt="You"
                          />

                          <AvatarFallback className="bg-[#c8f169]/25 text-xs text-[#5f7226]">
                            You
                          </AvatarFallback>
                        </Avatar>

                        <div className="flex-1 space-y-2">
                          <div className="relative">
                            <Input
                              placeholder={
                                replyingTo[post.id]
                                  ? "Write a reply..."
                                  : "Write a comment..."
                              }
                              value={newComment[post.id] || ""}
                              onChange={(e) =>
                                setNewComment((prev) => ({
                                  ...prev,
                                  [post.id]: e.target.value,
                                }))
                              }
                              onKeyPress={(e) => {
                                if (e.key === "Enter") {
                                  handleCommentSubmit(
                                    post.id,
                                    replyingTo[post.id] || undefined
                                  );
                                }
                              }}
                              className="min-h-[44px] border-border bg-background/90 pr-24 focus-visible:ring-[#c8f169]/50"
                            />

                            <div className="absolute right-1 top-1 flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setShowEmojiPicker((prev) => ({
                                    ...prev,
                                    [post.id]: !prev[post.id],
                                  }));

                                  setShowGifPicker((prev) => ({
                                    ...prev,
                                    [post.id]: false,
                                  }));
                                }}
                                className="h-8 w-8 rounded-full p-0 text-muted-foreground hover:text-[#5f7226]"
                              >
                                <Smile className="h-4 w-4" />
                              </Button>

                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setShowGifPicker((prev) => ({
                                    ...prev,
                                    [post.id]: !prev[post.id],
                                  }));

                                  setShowEmojiPicker((prev) => ({
                                    ...prev,
                                    [post.id]: false,
                                  }));
                                }}
                                className="h-8 w-8 rounded-full p-0 text-muted-foreground hover:text-[#5f7226]"
                              >
                                <ImagePlay className="h-4 w-4" />
                              </Button>
                            </div>
                          </div>

                          <div className="flex justify-end">
                            <Button
                              size="sm"
                              onClick={() =>
                                handleCommentSubmit(
                                  post.id,
                                  replyingTo[post.id] || undefined
                                )
                              }
                              disabled={!newComment[post.id]?.trim()}
                              className="h-8 rounded-full bg-primary px-4 text-xs font-medium text-primary-foreground hover:bg-[#34372b]"
                            >
                              <Send className="mr-2 h-3 w-3" />
                              {replyingTo[post.id] ? "Reply" : "Comment"}
                            </Button>
                          </div>
                        </div>
                      </div>

                      {/* Emoji Picker */}
                      {showEmojiPicker[post.id] && (
                        <div className="relative z-10 mb-4">
                          <div className="absolute left-0 top-0 overflow-hidden rounded-xl shadow-2xl">
                            <EmojiPicker
                              onEmojiClick={(e) =>
                                handleEmojiSelect(e.emoji, post.id)
                              }
                              theme={Theme.LIGHT}
                              width={300}
                              height={400}
                            />
                          </div>
                        </div>
                      )}

                      {/* GIF Picker */}
                      {showGifPicker[post.id] && (
                        <div className="relative z-10 mb-4">
                          <div className="absolute left-0 top-0 overflow-hidden rounded-xl bg-card shadow-2xl">
                            <GifPicker
                              onGifClick={(g) =>
                                handleGifSelect(g.url, post.id)
                              }
                              tenorApiKey="AIzaSyB78CUkLJjdlA67853bVqpcwjJaywRAlaQ"
                              width={300}
                              theme={Theme.LIGHT}
                            />
                          </div>
                        </div>
                      )}

                      {/* Cancel Reply */}
                      {replyingTo[post.id] && (
                        <div className="mb-3 flex items-center justify-between rounded-lg border border-[#c8f169]/60 bg-[#c8f169]/15 p-2">
                          <span className="text-xs font-medium text-[#5f7226]">
                            Replying to comment...
                          </span>

                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setReplyingTo((prev) => ({
                                ...prev,
                                [post.id]: null,
                              }))
                            }
                            className="h-6 text-xs text-muted-foreground hover:text-red-400"
                          >
                            Cancel
                          </Button>
                        </div>
                      )}

                      {/* Comments List */}
                      <div className="mt-6 space-y-4">
                        {post.commentsList &&
                          post.commentsList.map((comment) =>
                            renderComment(comment, post.id)
                          )}

                        {(!post.commentsList ||
                          post.commentsList.length === 0) && (
                          <div className="rounded-xl border border-dashed border-border bg-muted/50 py-8 text-center">
                            <MessageCircle className="mx-auto mb-2 h-8 w-8 text-muted-foreground/50" />

                            <p className="text-sm text-muted-foreground">
                              No comments yet. Be the first to share your
                              thoughts!
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </main>

      {/* Right Sidebar */}
      <aside className="fixed right-0 top-0 hidden h-screen w-80 overflow-y-auto border-l border-border bg-background/80 p-6 backdrop-blur-sm xl:block">
        <div className="mt-4 space-y-6">
          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />

            <Input
              placeholder="Search..."
              className="rounded-full border-border bg-card pl-9 focus-visible:ring-[#c8f169]/50"
            />
          </div>

          {/* Trending Topics */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-[0_12px_40px_rgba(25,28,15,0.08)]">
            <h3 className="mb-4 text-lg font-bold text-foreground">
              Trending for you
            </h3>

            <div className="space-y-4">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="group flex cursor-pointer items-start justify-between"
                >
                  <div>
                    <p className="text-xs text-muted-foreground">
                      Trending in Tech
                    </p>

                    <p className="text-sm font-semibold text-foreground transition-colors group-hover:text-[#5f7226]">
                      #WebDevelopment
                    </p>

                    <p className="text-xs text-muted-foreground">52.4K posts</p>
                  </div>

                  <MoreHorizontal className="h-4 w-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
              ))}
            </div>

            <Button
              variant="ghost"
              className="mt-4 w-full text-sm text-[#5f7226] hover:bg-[#c8f169]/25"
            >
              Show more
            </Button>
          </div>

          {/* Who to Follow */}
          <div className="rounded-2xl border border-border bg-card p-5 shadow-[0_12px_40px_rgba(25,28,15,0.08)]">
            <h3 className="mb-4 text-lg font-bold text-foreground">
              Who to follow
            </h3>

            <div className="space-y-4">
              {[1, 2].map((i) => (
                <div key={i} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Avatar className="h-10 w-10">
                      <AvatarFallback className="bg-muted text-foreground/90">
                        U{i}
                      </AvatarFallback>
                    </Avatar>

                    <div className="overflow-hidden">
                      <p className="truncate text-sm font-semibold">
                        User {i}
                      </p>

                      <p className="truncate text-xs text-muted-foreground">
                        @user{i}
                      </p>
                    </div>
                  </div>

                  <Button
                    size="sm"
                    className="h-8 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground hover:bg-[#34372b]"
                  >
                    Follow
                  </Button>
                </div>
              ))}
            </div>
          </div>

          <div className="px-2 text-xs text-muted-foreground">
            <p>© 2026 Kinda. Made for your circle.</p>
          </div>
        </div>
      </aside>
    </div>
  );
}

export { HomeFeed };
export default HomeFeed;