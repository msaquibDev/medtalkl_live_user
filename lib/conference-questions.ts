import { userApi } from "@/lib/user-auth";

export type ConferenceHallQuestion = {
  _id?: string;
  slug?: string;
  question: string;
  createdAt?: string;
  updatedAt?: string;
  conferenceId?: {
    _id: string;
    conferenceName?: string;
    slug?: string;
  };
  hallId?: {
    _id: string;
    hallName?: string;
    slug?: string;
  };
  userId?: {
    _id: string;
    fullName?: string;
  };
};

export type ConferenceHallQuestionsPagination = {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
  from?: number;
  to?: number;
  hasPreviousPage?: boolean;
  hasNextPage?: boolean;
};

type ConferenceHallQuestionResponse = {
  success: boolean;
  message: string;
  data?: ConferenceHallQuestion;
};

type ConferenceHallQuestionsResponse = {
  success: boolean;
  message: string;
  data: ConferenceHallQuestion[];
  pagination?: ConferenceHallQuestionsPagination;
};

function questionsPath(conferenceSlug: string, hallSlug: string) {
  return `/questions/my/conferences/slug/${encodeURIComponent(conferenceSlug)}/halls/slug/${encodeURIComponent(hallSlug)}`;
}

export async function submitConferenceHallQuestion(
  conferenceSlug: string,
  hallSlug: string,
  question: string,
) {
  const response = await userApi<ConferenceHallQuestionResponse>(
    `/questions/conferences/slug/${encodeURIComponent(conferenceSlug)}/halls/slug/${encodeURIComponent(hallSlug)}`,
    {
      method: "POST",
      body: JSON.stringify({ question }),
    },
    true,
  );
  if (response?.success !== true) {
    throw new Error(response?.message || "Could not submit your question.");
  }
  return response;
}

export async function fetchMyConferenceHallQuestions({
  conferenceSlug,
  hallSlug,
  page,
  limit,
  search = "",
  sortBy = "createdAt",
  order = "desc",
}: {
  conferenceSlug: string;
  hallSlug: string;
  page: number;
  limit: number;
  search?: string;
  sortBy?: "createdAt" | "updatedAt";
  order?: "asc" | "desc";
}) {
  const query = new URLSearchParams({
    page: String(page),
    limit: String(limit),
    sortBy,
    order,
  });
  if (search.trim()) query.set("search", search.trim());

  const response = await userApi<ConferenceHallQuestionsResponse>(
    `${questionsPath(conferenceSlug, hallSlug)}?${query.toString()}`,
    {},
    true,
  );
  if (response?.success !== true || !Array.isArray(response.data)) {
    throw new Error(response?.message || "Could not load your questions.");
  }
  return {
    questions: response.data,
    pagination: response.pagination,
  };
}
