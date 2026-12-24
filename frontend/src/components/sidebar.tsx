
"use client";

import Link from "next/link";
import type React from "react";
import { authUtils } from "@/lib/navigation";
import { closeWebSocket } from "@/lib/websocket";
import { siteConfig } from "@/config/site.config";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Home,
  Search,
  Bell,
  MessageSquare,
  Users,
  User,
  Plus,
  LogOut,
  Menu,
  X,
} from "lucide-react";

interface NavigationItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  href?: string;
}

interface SidebarNavigationProps {
  activeItem?: string;
  onNewPost?: () => void;
  notificationCount?: number;
  isMobileMenuOpen?: boolean;
  onMobileMenuToggle?: () => void;
}

function SidebarNavigation({
  activeItem,
  onNewPost,
  notificationCount = 0,
  isMobileMenuOpen = false,
  onMobileMenuToggle,
}: SidebarNavigationProps) {
  const [currentActive] = useState(activeItem);

  const navigationItems: NavigationItem[] = [
    { id: "home", label: "Home", icon: Home, href: "/" },
    { id: "explore", label: "Explore", icon: Search, href: "/explore" },
    {
      id: "notifications",
      label: "Notifications",
      icon: Bell,
      href: "/notifications",
    },
    {
      id: "messages",
      label: "Messages",
      icon: MessageSquare,
      href: "/messages",
    },
    { id: "groups", label: "Groups", icon: Users, href: "/groups" },
    { id: "profile", label: "Profile", icon: User, href: "/profile" },
  ];

  const handleLogout = async (event: React.MouseEvent) => {
    event.preventDefault();

    try {
      await fetch(`${siteConfig.domain}/api/logout`, {
        method: "POST",
        credentials: "include",
      });
    } finally {
      closeWebSocket();
      localStorage.setItem("logout", Date.now().toString());
      window.location.href = "/auth";
    }
  };

  const handleNewPost = () => {
    onNewPost?.();

    if (onMobileMenuToggle && isMobileMenuOpen) {
      onMobileMenuToggle();
    }
  };

  const handleNavItemClick = () => {
    if (onMobileMenuToggle && isMobileMenuOpen) {
      onMobileMenuToggle();
    }
  };

  return (
    <>
      {/* Mobile Menu Toggle */}
      <button
        onClick={onMobileMenuToggle}
        className="fixed right-4 top-4 z-50 rounded-xl border border-white/10 bg-[#171813] p-2.5 shadow-lg transition-colors hover:border-[#c8f169]/40 lg:hidden"
        aria-label="Toggle menu"
      >
        {isMobileMenuOpen ? (
          <X className="h-5 w-5 text-[#f4f3ed]" />
        ) : (
          <Menu className="h-5 w-5 text-[#f4f3ed]" />
        )}
      </button>

      {/* Mobile Overlay */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden"
          onClick={onMobileMenuToggle}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed left-0 top-0 z-40 flex h-screen w-72 flex-col
          border-r border-white/[0.07] bg-[#171813]
          transition-transform duration-300 ease-in-out
          lg:z-30 lg:translate-x-0
          ${
            isMobileMenuOpen
              ? "translate-x-0"
              : "-translate-x-full"
          }
        `}
      >
        {/* Brand */}
        <div className="border-b border-white/[0.07] px-7 py-7">
          <Link href="/" className="group flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#c8f169] text-xl font-black tracking-tighter text-[#171813] transition-transform duration-200 group-hover:rotate-[-5deg]">
              k.
            </div>

            <div>
              <h1 className="text-[1.65rem] font-black lowercase tracking-[-0.07em] text-[#f4f3ed]">
                Kinda
              </h1>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#85877e]">
                Your circle, your space
              </p>
            </div>
          </Link>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto px-4 py-7">
          <p className="mb-4 px-4 text-[10px] font-bold uppercase tracking-[0.2em] text-[#66685f]">
            Menu
          </p>

          <ul className="space-y-1.5">
            {navigationItems.map((item) => {
              const Icon = item.icon;
              const isActive = currentActive === item.id;

              const itemClass = `
                group relative flex w-full items-center gap-4
                rounded-xl px-4 py-3.5 text-left
                transition-all duration-200
                ${
                  isActive
                    ? "bg-[#c8f169]/10 font-semibold text-[#c8f169]"
                    : "text-[#85877e] hover:bg-white/[0.04] hover:text-[#f4f3ed]"
                }
              `;

              if (item.id === "profile") {
                return (
                  <li key={item.id}>
                    <button
                      onClick={async () => {
                        try {
                          const user = await authUtils.CurrentUser();
                          window.location.href = `/profile/${user.url}`;
                          handleNavItemClick();
                        } catch (error) {
                          console.error("Failed to load profile:", error);
                        }
                      }}
                      className={itemClass}
                    >
                      {isActive && (
                        <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full bg-[#c8f169]" />
                      )}

                      <Icon
                        className={`h-5 w-5 transition-transform duration-200 group-hover:scale-110 ${
                          isActive ? "text-[#c8f169]" : ""
                        }`}
                      />

                      <span className="text-sm">{item.label}</span>
                    </button>
                  </li>
                );
              }

              return (
                <li key={item.id}>
                  <Link
                    href={item.href || "/"}
                    onClick={handleNavItemClick}
                    className={itemClass}
                  >
                    {isActive && (
                      <span className="absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full bg-[#c8f169]" />
                    )}

                    <Icon
                      className={`h-5 w-5 transition-transform duration-200 group-hover:scale-110 ${
                        isActive ? "text-[#c8f169]" : ""
                      }`}
                    />

                    <span className="text-sm">{item.label}</span>

                    {item.id === "notifications" &&
                      notificationCount > 0 && (
                        <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-[#c8f169] px-1.5 text-[10px] font-bold text-[#171813]">
                          {notificationCount > 99
                            ? "99+"
                            : notificationCount}
                        </span>
                      )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Bottom Actions */}
        <div className="space-y-3 border-t border-white/[0.07] p-5">
          <Button
            onClick={handleNewPost}
            className="h-12 w-full rounded-xl bg-[#c8f169] text-sm font-bold text-[#171813] shadow-lg shadow-[#c8f169]/10 transition-all duration-200 hover:bg-[#d4f585] hover:shadow-[#c8f169]/20"
          >
            <Plus className="mr-2 h-5 w-5" />
            New Post
          </Button>

          <Button
            onClick={handleLogout}
            variant="ghost"
            className="h-11 w-full justify-start rounded-xl px-4 text-sm font-medium text-[#85877e] transition-colors hover:bg-red-500/10 hover:text-red-400"
          >
            <LogOut className="mr-3 h-5 w-5" />
            Logout
          </Button>

          <p className="px-2 pt-2 text-[10px] text-[#66685f]">
            © 2026 Kinda
          </p>
        </div>
      </aside>
    </>
  );
}

export { SidebarNavigation };
export default SidebarNavigation;
