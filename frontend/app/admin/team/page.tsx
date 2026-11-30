"use client";

import {
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import Cropper, { type Area } from "react-easy-crop";
import toast from "react-hot-toast";
import {
  Building2,
  Camera,
  Crop,
  Plus,
  RefreshCw,
  Search,
  Users,
  X,
  Pencil,
  Trash2,
  Check,
} from "lucide-react";
import { API, post, mediaUrl } from "@/lib/api";
import { useAdminData } from "@/components/admin/useAdminData";
import { usePagedList, useDebouncedValue } from "@/components/admin/usePagedList";
import Pagination from "@/components/admin/Pagination";
import AdminGate from "@/components/admin/AdminGate";

type Member = {
  id: string;
  name: string;
  designation: string;
  imageUrl?: string | null;
  bio?: string | null;
  order?: number;
  departmentId?: string | null;
  department?: { name: string } | null;
};
const SORT_OPTIONS = [
  { value: "order:asc", label: "Display order" },
  { value: "name:asc", label: "Name (A–Z)" },
  { value: "name:desc", label: "Name (Z–A)" },
];
const field =
  "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-primary-500 focus:ring-4 focus:ring-primary-50";

async function cropToBase64(src: string, area: Area): Promise<string> {
  const img = new Image();
  img.src = src;
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("Image could not be loaded"));
  });
  const canvas = document.createElement("canvas");
  canvas.width = 480;
  canvas.height = 480;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas is unavailable");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 480, 480);
  ctx.drawImage(img, area.x, area.y, area.width, area.height, 0, 0, 480, 480);
  return canvas.toDataURL("image/jpeg", 0.82);
}

async function teamRequest(
  path: string,
  method: "PATCH" | "DELETE",
  body?: Record<string, unknown>,
) {
  const response = await fetch(`${API}/api${path}`, {
    method,
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const error: { message?: string; error?: string } = await response
      .json()
      .catch(() => ({}));
    throw new Error(
      error.message || error.error || `Request failed (${response.status})`,
    );
  }
}

export default function Page() {
  // Session only; the directory is paged on the server.
  const { user, loading } = useAdminData([]);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState(SORT_OPTIONS[0].value);
  const debouncedSearch = useDebouncedValue(search.trim(), 300);
  const [sortKey, sortOrder] = sortBy.split(":");
  const list = usePagedList<Member, { totalMembers: number }>("/team", {
    search: debouncedSearch,
    sort: sortKey,
    order: sortOrder,
  });
  const members = list.items;
  const refresh = list.refresh;
  const [name, setName] = useState("");
  const [designation, setDesignation] = useState("");
  const [bio, setBio] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [sourceImage, setSourceImage] = useState<string | null>(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [cropArea, setCropArea] = useState<Area | null>(null);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [deleting, setDeleting] = useState<Member | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesignation, setEditDesignation] = useState("");
  const [editBio, setEditBio] = useState("");
  const [editImage, setEditImage] = useState("");
  const [cropForEdit, setCropForEdit] = useState(false);
  const [cropping, setCropping] = useState(false);

  function handleFile(event: ChangeEvent<HTMLInputElement>, forEdit = false) {
    setCropForEdit(forEdit);
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/"))
      return toast.error("Select an image file");
    if (file.size > 5 * 1024 * 1024)
      return toast.error("Maximum image size is 5 MB");
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setSourceImage(reader.result);
        setZoom(1);
        setCrop({ x: 0, y: 0 });
        setCropArea(null);
      }
    };
    reader.onerror = () => toast.error("Unable to read image");
    reader.readAsDataURL(file);
  }

  async function saveCrop() {
    if (!sourceImage || !cropArea) return toast.error("Crop is not ready");
    setCropping(true);
    try {
      const result = await cropToBase64(sourceImage, cropArea);
      if (cropForEdit) setEditImage(result);
      else setImageUrl(result);
      setSourceImage(null);
      toast.success("Image cropped and ready");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Crop failed");
    } finally {
      setCropping(false);
    }
  }

  async function createMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim().length < 2 || designation.trim().length < 2)
      return toast.error("Name and designation need at least 2 characters");
    setSaving(true);
    try {
      await post("/team", {
        name: name.trim(),
        designation: designation.trim(),
        bio: bio.trim(),
        ...(imageUrl ? { imageUrl } : {}),
      });
      toast.success("Team member added");
      setName("");
      setDesignation("");
      setBio("");
      setImageUrl("");
      await refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to add member",
      );
    } finally {
      setSaving(false);
    }
  }

  function openEdit(member: Member) {
    setEditing(member);
    setEditName(member.name);
    setEditDesignation(member.designation);
    setEditBio(member.bio || "");
    setEditImage(member.imageUrl || "");
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    if (editName.trim().length < 2 || editDesignation.trim().length < 2) {
      toast.error("Name and designation need at least 2 characters");
      return;
    }
    setSaving(true);
    try {
      await teamRequest(`/team/${encodeURIComponent(editing.id)}`, "PATCH", {
        name: editName.trim(),
        designation: editDesignation.trim(),
        bio: editBio.trim(),
        // The list holds a link to the current photo; send only a new or removed one.
        ...(editImage !== (editing.imageUrl || "") ? { imageUrl: editImage || null } : {}),
      });
      toast.success("Team member updated");
      setEditing(null);
      await refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to update team member",
      );
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setSaving(true);
    try {
      await teamRequest(`/team/${encodeURIComponent(deleting.id)}`, "DELETE");
      toast.success("Team member deleted");
      setDeleting(null);
      await refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Unable to delete team member",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminGate loading={loading} user={user}>
      <div className="space-y-6 pb-12">
        <section className="relative overflow-hidden rounded-3xl bg-slate-950 px-7 py-9 text-white shadow-xl shadow-slate-200/60">
          <div className="pointer-events-none absolute -right-10 -top-16 h-64 w-64 rounded-full bg-primary-500/20 blur-3xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-[.22em] text-primary-300">
                Recruitment / Organization
              </p>
              <h1 className="mt-3 text-3xl font-bold tracking-tight md:text-4xl">
                Our Team
              </h1>
              <p className="mt-3 text-sm text-slate-300">
                Build and manage your public-facing team directory.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refresh()}
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm font-semibold hover:bg-white/20"
            >
              <RefreshCw size={16} /> Refresh data
            </button>
          </div>
        </section>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div>
              <p className="text-sm text-slate-500">Total team members</p>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {list.response?.totalMembers ?? 0}
              </p>
            </div>
            <span className="rounded-xl bg-primary-50 p-3 text-primary-700">
              <Users size={24} />
            </span>
          </div>
          <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div>
              <p className="text-sm text-slate-500">Matching results</p>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {list.total}
              </p>
            </div>
            <span className="rounded-xl bg-emerald-50 p-3 text-emerald-700">
              <Search size={24} />
            </span>
          </div>
        </div>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm md:p-7">
          <div className="mb-6">
            <h2 className="text-lg font-bold text-slate-900">
              Add team member
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Upload, crop and preview a profile photo before publishing.
            </p>
          </div>
          <form
            onSubmit={createMember}
            className="grid gap-5 lg:grid-cols-[240px_1fr]"
          >
            <div>
              <div className="flex aspect-square items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50">
                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt="Profile preview"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-slate-400">
                    <Camera size={32} />
                    <span className="text-xs">Profile image preview</span>
                  </div>
                )}
              </div>
              <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-50 px-4 py-3 text-sm font-semibold text-primary-700 hover:bg-primary-100">
                <Camera size={16} />{" "}
                {imageUrl ? "Change image" : "Upload image"}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleFile}
                />
              </label>
              {imageUrl && (
                <button
                  type="button"
                  onClick={() => setImageUrl("")}
                  className="mt-2 w-full text-xs font-medium text-rose-600 hover:underline"
                >
                  Remove image
                </button>
              )}
              <p className="mt-2 text-center text-xs text-slate-400">
                JPG, PNG or WebP · Max 5 MB · 1:1 crop
              </p>
            </div>
            <div className="grid content-start gap-4 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-slate-700">
                Full name
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Ayesha Rahman"
                  className={`mt-2 ${field}`}
                />
              </label>
              <label className="block text-sm font-semibold text-slate-700">
                Designation
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="e.g. Software Engineer"
                  className={`mt-2 ${field}`}
                />
              </label>
              <label className="block text-sm font-semibold text-slate-700 sm:col-span-2">
                Short biography
                <textarea
                  rows={4}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="A short professional introduction..."
                  className={`mt-2 ${field} resize-y`}
                />
              </label>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary-700 px-5 py-3 text-sm font-semibold text-white hover:bg-primary-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus size={17} />
                  {saving ? "Saving..." : "Add team member"}
                </button>
              </div>
            </div>
          </form>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 px-6 py-5">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Team directory
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Browse your published team members.
              </p>
            </div>
            <div className="flex w-full flex-wrap gap-3 sm:w-auto">
              <div className="relative w-full sm:w-72">
                <Search
                  size={17}
                  className="absolute left-3 top-3.5 text-slate-400"
                />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search name or designation..."
                  aria-label="Search team members"
                  className={`${field} pl-10`}
                />
              </div>
              <select
                aria-label="Sort by"
                title="Sort by"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className={`${field} w-full sm:w-48`}
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    Sort: {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] table-fixed text-sm">
              <colgroup>
                <col className="w-[30%]" />
                <col className="w-[24%]" />
                <col className="w-[30%]" />
                <col className="w-[16%]" />
              </colgroup>
              <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-4 text-left">Member</th>
                  <th className="px-6 py-4 text-left">Designation</th>
                  <th className="px-6 py-4 text-left">Biography</th>
                  <th className="px-6 py-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody
                className={`divide-y divide-slate-100 transition-opacity ${list.loading ? "opacity-60" : ""}`}
              >
                {members.map((member) => (
                  <tr key={member.id} className="hover:bg-slate-50/80">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        {member.imageUrl ? (
                          <img
                            src={mediaUrl(member.imageUrl)}
                            alt={member.name}
                            className="h-12 w-12 shrink-0 rounded-xl object-cover"
                            onError={(event) => {
                              event.currentTarget.style.display = "none";
                            }}
                          />
                        ) : (
                          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
                            <Users size={20} />
                          </span>
                        )}
                        <span className="min-w-0 break-words font-semibold text-slate-900">
                          {member.name}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-slate-700">
                      {member.designation}
                    </td>
                    <td className="px-6 py-4 text-slate-500">
                      <p className="line-clamp-2 break-words">
                        {member.bio || "—"}
                      </p>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(member)}
                          title="Edit member"
                          aria-label={`Edit ${member.name}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary-50 text-primary-700 transition hover:bg-primary-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600"
                        >
                          <Pencil size={17} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleting(member)}
                          title="Delete member"
                          aria-label={`Delete ${member.name}`}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600 transition hover:bg-rose-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-600"
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {members.length === 0 && (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                {list.error ? (
                  <span className="text-rose-600">{list.error}</span>
                ) : list.loading ? (
                  "Loading team members..."
                ) : (
                  "No team members found."
                )}
              </div>
            )}
          </div>
          <Pagination
            page={list.page}
            pageSize={list.pageSize}
            total={list.total}
            onPageChange={list.setPage}
            onPageSizeChange={list.setPageSize}
            loading={list.loading}
            label="team members"
          />
        </section>
      </div>

      {editing && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit team member"
          className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-slate-950/75 p-4"
        >
          <form
            onSubmit={saveEdit}
            className="my-auto w-full max-w-xl space-y-4 rounded-2xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-bold text-slate-900">
                Edit team member
              </h3>
              <button
                type="button"
                aria-label="Close edit dialog"
                onClick={() => setEditing(null)}
                disabled={saving}
              >
                <X size={20} />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              {editImage ? (
                <img
                  src={mediaUrl(editImage)}
                  alt="Current profile"
                  className="h-24 w-24 rounded-xl object-cover"
                />
              ) : (
                <div className="flex h-24 w-24 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                  <Camera size={28} />
                </div>
              )}
              <div className="space-y-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-primary-50 px-4 py-2 text-sm font-semibold text-primary-700 hover:bg-primary-100">
                  <Camera size={16} /> Change photo
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(event) => handleFile(event, true)}
                  />
                </label>
                {editImage && (
                  <button
                    type="button"
                    onClick={() => setEditImage("")}
                    className="block text-xs font-semibold text-rose-600"
                  >
                    Remove photo
                  </button>
                )}
              </div>
            </div>
            <label className="block text-sm font-semibold text-slate-700">
              Full name
              <input
                className={`mt-2 ${field}`}
                required
                minLength={2}
                maxLength={100}
                value={editName}
                onChange={(event) => setEditName(event.target.value)}
              />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Designation
              <input
                className={`mt-2 ${field}`}
                required
                minLength={2}
                maxLength={120}
                value={editDesignation}
                onChange={(event) => setEditDesignation(event.target.value)}
              />
            </label>
            <label className="block text-sm font-semibold text-slate-700">
              Short biography
              <textarea
                className={`mt-2 ${field}`}
                rows={4}
                value={editBio}
                onChange={(event) => setEditBio(event.target.value)}
              />
            </label>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditing(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-primary-700 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                <Check size={16} />
                {saving ? "Saving..." : "Save changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {deleting && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="Confirm team member deletion"
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <span className="inline-flex rounded-xl bg-rose-50 p-3 text-rose-700">
              <Trash2 size={24} />
            </span>
            <h3 className="mt-4 text-xl font-bold text-slate-900">
              Delete team member?
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              Delete <strong>{deleting.name}</strong> from the team directory?
              This action cannot be undone.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => setDeleting(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void confirmDelete()}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                <Trash2 size={16} />
                {saving ? "Deleting..." : "Delete member"}
              </button>
            </div>
          </div>
        </div>
      )}

      {sourceImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Crop team member image"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
        >
          <div className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Crop profile image
                </h3>
                <p className="text-xs text-slate-500">
                  Drag to reposition, then adjust zoom.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close crop dialog"
                onClick={() => setSourceImage(null)}
              >
                <X size={20} />
              </button>
            </div>
            <div className="relative h-[360px] bg-slate-900">
              <Cropper
                image={sourceImage}
                crop={crop}
                zoom={zoom}
                aspect={1}
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropComplete={(_, pixels) => setCropArea(pixels)}
              />
            </div>
            <div className="space-y-4 p-6">
              <label className="flex items-center gap-4 text-sm text-slate-700">
                Zoom
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="w-full accent-primary-700"
                />
              </label>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setSourceImage(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={cropping}
                  onClick={() => void saveCrop()}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  <Crop size={16} />
                  {cropping ? "Processing..." : "Crop & use image"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AdminGate>
  );
}
